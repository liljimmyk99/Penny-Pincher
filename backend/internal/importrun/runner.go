// Package importrun runs checked imports in the background: it writes the
// ready rows in batches, publishes progress for the stream and for getImport,
// and handles cancel. Undo and start-up recovery are plain store operations.
package importrun

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// DefaultBatchSize is how many rows each transaction writes.
const DefaultBatchSize = 200

// After each batch the runner pauses for a share of the time that batch held
// the write lock, so other writers get a turn. SQLite has one writer, and its
// busy handler only polls (backing off to 100ms between tries): a runner that
// takes the lock again at once starves every other write (a session touch, a
// cancel, an expense) into SQLITE_BUSY after busy_timeout. Half the batch time
// leaves a gap a poll hits with high odds, at about 1.5× the import's time.
const (
	yieldShare = 2 // pause = batch time / yieldShare
	yieldMin   = 2 * time.Millisecond
	yieldMax   = 250 * time.Millisecond
)

// yieldAfter is the pause after a batch that held the write lock for held.
func yieldAfter(held time.Duration) time.Duration {
	return min(max(held/yieldShare, yieldMin), yieldMax)
}

const (
	reasonUnknownName = "A category or income source in the file no longer exists. Nothing from this file was kept."
	reasonWriteFailed = "The import could not be completed. Nothing from this file was kept."
)

// YearProgress is the per-year part of Progress.
type YearProgress struct {
	Year      int
	RowsDone  int
	RowsTotal int
}

// Progress is a snapshot of a running import.
type Progress struct {
	RowsDone     int
	RowsTotal    int     // ready rows only
	CurrentMonth *string // YYYY-MM of the latest row written; nil before the first batch
	ETASeconds   *int    // nil until the first batch is written
	Years        []YearProgress
}

// Options configure a Runner. Zero values use the defaults.
type Options struct {
	BatchSize int
	// AfterBatch, if set, runs in the import goroutine after each batch is
	// written and published. It is a test hook for pausing a run mid-way.
	AfterBatch func(importID int64)
}

// Runner owns the import goroutines of one API process.
type Runner struct {
	imports    store.Imports
	categories store.Categories
	sources    store.IncomeSources
	ctx        context.Context
	opts       Options

	mu   sync.Mutex
	runs map[int64]*Run
}

// New returns a Runner. ctx is the process lifetime: when it ends, running
// imports stop where they are, and RecoverRunning fails them at the next
// start-up. db is the database to write to and o the options; a batch size of 0 or less means
// DefaultBatchSize.
func New(ctx context.Context, db *sql.DB, o Options) *Runner {
	if o.BatchSize <= 0 {
		o.BatchSize = DefaultBatchSize
	}
	return &Runner{
		imports:    store.Imports{DB: db},
		categories: store.Categories{DB: db},
		sources:    store.IncomeSources{DB: db},
		ctx:        ctx,
		opts:       o,
		runs:       map[int64]*Run{},
	}
}

// Run is one import being written. Its methods are safe for concurrent use.
type Run struct {
	userID, id int64
	started    time.Time

	cancelOnce sync.Once
	cancelCh   chan struct{}
	done       chan struct{}

	mu      sync.Mutex
	prog    Progress
	changed chan struct{}
}

// Progress returns the latest snapshot.
func (r *Run) Progress() Progress {
	r.mu.Lock()
	defer r.mu.Unlock()
	p := r.prog
	p.Years = append([]YearProgress(nil), p.Years...)
	return p
}

// Changed returns a channel that is closed at the next progress update.
// Fetch it before reading Progress so no update is missed.
func (r *Run) Changed() <-chan struct{} {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.changed
}

// Done is closed when the run has ended: completed, cancelled, failed, or
// stopped by process shutdown.
func (r *Run) Done() <-chan struct{} { return r.done }

// publish applies update to the run's progress under its lock and wakes everyone waiting on
// Changed.
func (r *Run) publish(update func(*Progress)) {
	r.mu.Lock()
	update(&r.prog)
	close(r.changed)
	r.changed = make(chan struct{})
	r.mu.Unlock()
}

// Find returns the user's active run for the import, or nil. id is the import's id. A run that
// belongs to someone other than userID counts as not found, and so does one that has ended.
func (rn *Runner) Find(userID, id int64) *Run {
	rn.mu.Lock()
	defer rn.mu.Unlock()
	if r := rn.runs[id]; r != nil && r.userID == userID {
		return r
	}
	return nil
}

// Start moves the import from review to running and begins writing it in the
// background. The store's errors (ErrNotFound, ErrImportInProgress,
// ErrImportWrongStatus) pass through. If the file no longer matches the
// user's categories or income sources, the import ends failed, nothing is
// written, and that failed import is returned. userID must own the import id. On success it returns
// the import as running; ctx covers only this call, not the background run. Any other error also
// ends the import as failed.
func (rn *Runner) Start(ctx context.Context, userID, id int64) (store.Import, error) {
	imp, err := rn.imports.Start(ctx, userID, id)
	if err != nil {
		return store.Import{}, err
	}
	// fail ends the import as failed with reason, even if the request has been abandoned.
	fail := func(reason string) (store.Import, error) {
		return rn.imports.Rollback(context.WithoutCancel(ctx), userID, id, store.ImportRunning, store.ImportFailed, &reason)
	}
	rows, err := rn.imports.Rows(ctx, userID, id, true)
	if err != nil {
		_, _ = fail(reasonWriteFailed)
		return store.Import{}, err
	}
	resolved, err := rn.resolve(ctx, userID, rows)
	if errors.Is(err, errUnknownName) {
		return fail(reasonUnknownName)
	}
	if err != nil {
		_, _ = fail(reasonWriteFailed)
		return store.Import{}, err
	}

	run := &Run{
		userID: userID, id: id, started: time.Now(),
		cancelCh: make(chan struct{}), done: make(chan struct{}), changed: make(chan struct{}),
		prog: initialProgress(resolved),
	}
	rn.mu.Lock()
	rn.runs[id] = run
	rn.mu.Unlock()
	go rn.exec(run, resolved)
	return imp, nil
}

// Cancel stops a running import after its current batch, deletes everything it
// added and returns the cancelled import. An import that is not running
// (including one that finished meanwhile) is ErrImportWrongStatus. userID must own the import id,
// else the error is ErrNotFound. If ctx ends first, its error is returned and the import is still
// cancelled in the background.
func (rn *Runner) Cancel(ctx context.Context, userID, id int64) (store.Import, error) {
	imp, err := rn.imports.Get(ctx, userID, id)
	if err != nil {
		return store.Import{}, err
	}
	if imp.Status != store.ImportRunning {
		return store.Import{}, store.ErrImportWrongStatus
	}
	run := rn.Find(userID, id)
	if run == nil {
		// Marked running but no goroutine here; nothing is writing it.
		return rn.imports.Rollback(ctx, userID, id, store.ImportRunning, store.ImportCancelled, nil)
	}
	run.cancelOnce.Do(func() { close(run.cancelCh) })
	select {
	case <-run.done:
	case <-ctx.Done():
		return store.Import{}, ctx.Err()
	}
	imp, err = rn.imports.Get(ctx, userID, id)
	if err != nil {
		return store.Import{}, err
	}
	if imp.Status != store.ImportCancelled {
		return store.Import{}, store.ErrImportWrongStatus
	}
	return imp, nil
}

var errUnknownName = errors.New("unknown category or source")

// resolve turns checked rows into rows ready to write, matching category and source names, ignoring
// case, to the ids userID has now. The order is kept. It returns errUnknownName when a name is gone
// or a row lacks a required value.
func (rn *Runner) resolve(ctx context.Context, userID int64, rows []store.ImportRow) ([]store.ResolvedImportRow, error) {
	cats, err := rn.categories.List(ctx, userID)
	if err != nil {
		return nil, err
	}
	srcs, err := rn.sources.List(ctx, userID)
	if err != nil {
		return nil, err
	}
	catID := make(map[string]int64, len(cats))
	for _, c := range cats {
		catID[strings.ToLower(c.Name)] = c.ID
	}
	srcID := make(map[string]int64, len(srcs))
	for _, s := range srcs {
		srcID[strings.ToLower(s.Name)] = s.ID
	}
	out := make([]store.ResolvedImportRow, 0, len(rows))
	for _, r := range rows {
		if r.Date == nil {
			return nil, errUnknownName
		}
		x := store.ResolvedImportRow{Sheet: r.Sheet, Date: *r.Date, Note: r.Note}
		if r.Sheet == store.SheetIncome {
			if r.Source == nil || r.Gross == nil || r.Taxable == nil || r.Net == nil {
				return nil, errUnknownName
			}
			id, ok := srcID[strings.ToLower(*r.Source)]
			if !ok {
				return nil, errUnknownName
			}
			x.SourceID, x.Gross, x.Taxable, x.Net = id, *r.Gross, *r.Taxable, *r.Net
		} else {
			if r.Category == nil || r.Merchant == nil || r.Amount == nil {
				return nil, errUnknownName
			}
			id, ok := catID[strings.ToLower(*r.Category)]
			if !ok {
				return nil, errUnknownName
			}
			x.CategoryID, x.Merchant, x.Amount = id, *r.Merchant, *r.Amount
		}
		out = append(out, x)
	}
	return out, nil
}

// yearOf returns the year of date, which is YYYY-MM-DD.
func yearOf(date string) int {
	y, _ := strconv.Atoi(date[:4])
	return y
}

// initialProgress returns the progress before anything is written: the total and the per-year
// totals of rows, which must be oldest first.
func initialProgress(rows []store.ResolvedImportRow) Progress {
	p := Progress{RowsTotal: len(rows), Years: []YearProgress{}}
	for _, r := range rows { // rows are oldest first, so years come out in order
		y := yearOf(r.Date)
		if n := len(p.Years); n == 0 || p.Years[n-1].Year != y {
			p.Years = append(p.Years, YearProgress{Year: y})
		}
		p.Years[len(p.Years)-1].RowsTotal++
	}
	return p
}

// exec writes rows batch by batch, then marks the import completed. It checks for a cancel between
// batches and rolls everything back on a cancel or a write error. On process shutdown it stops
// without a rollback and leaves that to RecoverRunning. When it returns, run is no longer findable
// and its Done channel is closed.
func (rn *Runner) exec(run *Run, rows []store.ResolvedImportRow) {
	defer func() {
		rn.mu.Lock()
		delete(rn.runs, run.id)
		rn.mu.Unlock()
		close(run.done)
	}()
	// fail deletes what was written and marks the import failed.
	fail := func() {
		reason := reasonWriteFailed
		_, _ = rn.imports.Rollback(context.WithoutCancel(rn.ctx), run.userID, run.id,
			store.ImportRunning, store.ImportFailed, &reason)
	}
	// cancelled reports whether a cancel was asked for, after rolling the import back if so.
	cancelled := func() bool {
		select {
		case <-run.cancelCh:
			_, _ = rn.imports.Rollback(context.WithoutCancel(rn.ctx), run.userID, run.id,
				store.ImportRunning, store.ImportCancelled, nil)
			return true
		default:
			return false
		}
	}

	for i := 0; i < len(rows); i += rn.opts.BatchSize {
		if cancelled() || rn.ctx.Err() != nil {
			return
		}
		end := min(i+rn.opts.BatchSize, len(rows))
		batch := rows[i:end]
		began := time.Now()
		err := rn.imports.WriteBatch(rn.ctx, run.userID, run.id, batch)
		held := time.Since(began)
		if rn.ctx.Err() != nil || errors.Is(err, store.ErrImportWrongStatus) {
			return // shutting down (recovery fails it), or someone else ended it
		}
		if err != nil {
			fail()
			return
		}
		rn.advance(run, batch, end, len(rows))
		if rn.opts.AfterBatch != nil {
			rn.opts.AfterBatch(run.id)
		}
		if end < len(rows) {
			rn.yield(run, yieldAfter(held))
		}
	}
	if cancelled() || rn.ctx.Err() != nil {
		return
	}
	if _, err := rn.imports.Complete(rn.ctx, run.userID, run.id); err != nil &&
		!errors.Is(err, store.ErrImportWrongStatus) && rn.ctx.Err() == nil {
		fail()
	}
}

// yield waits d before the next batch, or less if the run is cancelled or the
// process is stopping (the loop then sees it at once).
func (rn *Runner) yield(run *Run, d time.Duration) {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
	case <-run.cancelCh:
	case <-rn.ctx.Done():
	}
}

// advance publishes run's progress after batch was written. done and total are row counts, with
// batch included in done. The time left is estimated from the average time per row so far.
func (rn *Runner) advance(run *Run, batch []store.ResolvedImportRow, done, total int) {
	month := batch[len(batch)-1].Date[:7]
	eta := int(time.Since(run.started).Seconds() / float64(done) * float64(total-done))
	run.publish(func(p *Progress) {
		p.RowsDone = done
		p.CurrentMonth = &month
		p.ETASeconds = &eta
		for _, r := range batch {
			y := yearOf(r.Date)
			for i := range p.Years {
				if p.Years[i].Year == y {
					p.Years[i].RowsDone++
				}
			}
		}
	})
}
