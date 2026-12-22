package backup

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"path"
	"sort"
	"strings"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// Status is where a Run stands.
type Status string

const (
	StatusRunning   Status = "running"
	StatusSucceeded Status = "succeeded"
	StatusFailed    Status = "failed"
)

// Errors for the admin download path.
var (
	ErrNotFound = errors.New("backup not found")
	ErrNotReady = errors.New("backup is not ready to download")
)

// Run is one backup as the admin panel shows it. Stored snapshots have an
// opaque id derived from their bucket key; the running or failed run in this
// process has a "run-" id and no download.
type Run struct {
	ID       string
	Kind     Kind
	Status   Status
	Started  time.Time
	Finished *time.Time
	Size     *int64
	// Error is a short, fixed reason for a failed run. Never the error text,
	// which could carry bucket or path details.
	Error string

	// While running: the step and its bytes (total nil when not known).
	Phase      Phase
	BytesDone  *int64
	BytesTotal *int64

	// Only for a succeeded snapshot in the folder: its path in the container,
	// on the host (with BACKUP_HOST_DIR) and an scp line (with BACKUP_SSH_HOST).
	Location    string
	HostPath    string
	CopyCommand string
	// Verification is Verified or CheckFailed; "" when the snapshot was never
	// checked (or there is none).
	Verification string
	// Duration is known for runs finished by this process.
	Duration *time.Duration
}

const failedMessage = "The backup failed. Check the server logs."

// idForKey returns the public id of the stored snapshot at key: its base64url form, without
// padding.
func idForKey(key string) string { return base64.RawURLEncoding.EncodeToString([]byte(key)) }

// keyForID returns the bucket key inside id, and false when id isn't valid base64url. The key is
// unchecked input; look it up with find before using it.
func keyForID(id string) (string, bool) {
	b, err := base64.RawURLEncoding.DecodeString(id)
	if err != nil {
		return "", false
	}
	return string(b), true
}

// knownKind reports whether k is one of the three snapshot kinds.
func knownKind(k Kind) bool { return k == Weekly || k == Monthly || k == Manual }

// runFromResult returns the finished run r describes, under its "run-" id and without size or
// location. A failed one carries the fixed message, not the error text.
func (s *Service) runFromResult(r Result) Run {
	fin := r.Finished
	out := Run{ID: r.ID, Kind: r.Kind, Started: r.At, Finished: &fin, Status: StatusSucceeded}
	if r.Duration > 0 {
		d := r.Duration
		out.Duration = &d
	}
	if r.Err != nil {
		out.Status, out.Error = StatusFailed, failedMessage
	}
	return out
}

// checked adds a stored snapshot's verification result. One that failed its
// check is not a succeeded backup, so it gets no download or location. r is changed in place;
// result is Verified, CheckFailed or "" for never checked.
func checked(r *Run, result string) {
	r.Verification = result
	if result == CheckFailed {
		r.Status, r.Error = StatusFailed, failedMessage
	}
}

// locate fills the location fields of a succeeded run stored under key. It fills r in place, and
// does nothing for a run that didn't succeed or when snapshots are stored in S3.
func (s *Service) locate(r *Run, key string) {
	if r.Status != StatusSucceeded {
		return
	}
	d, ok := s.Bucket.(*LocalDir)
	if !ok {
		return
	}
	p, err := d.Path(key)
	if err != nil {
		return
	}
	r.Location = p
	if s.HostDir == "" {
		return
	}
	r.HostPath = path.Join(s.HostDir, key)
	if s.SSHHost != "" {
		r.CopyCommand = "scp " + s.SSHHost + ":" + ShellQuote(r.HostPath) + " ."
	}
}

// ShellQuote quotes s for a POSIX shell. Paths are validated to safe
// characters already; this keeps the scp line safe regardless.
func ShellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

// finalRun is the Run of a finished result: a succeeded run carries its
// stored snapshot's id, size and location. res is the outcome of the run.
func (s *Service) finalRun(ctx context.Context, res Result) Run {
	r := s.runFromResult(res)
	if res.Key != "" {
		// A lookup error only leaves the run "not checked"; the list reports it.
		checks, _ := store.BackupVerifications(ctx, s.DB)
		r.Verification = checks[res.Key]
	}
	if r.Status == StatusSucceeded && res.Key != "" {
		r.ID = idForKey(res.Key)
		if o, ok := s.find(ctx, res.Key); ok {
			r.Size = &o.Size
		}
		s.locate(&r, res.Key)
	}
	return r
}

// LastRun returns the most recent run in this process (running, or the last to
// finish), or nil if none has started. A succeeded run carries its stored
// snapshot's id and size when the snapshot can be found.
func (s *Service) LastRun(ctx context.Context) *Run {
	s.mu.Lock()
	cur, last := s.running, s.last
	var r Run
	if cur != nil {
		r = cur.runLocked()
	}
	s.mu.Unlock()
	if cur != nil {
		return &r
	}
	if last == nil {
		return nil
	}
	r = s.finalRun(ctx, *last)
	return &r
}

// Runs lists every known backup, newest first: the stored snapshots of all
// kinds, plus this process's running or failed run (which has no snapshot).
func (s *Service) Runs(ctx context.Context) ([]Run, error) {
	var out []Run
	have := map[string]bool{}
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		return nil, err
	}
	for _, k := range []Kind{Weekly, Monthly, Manual} {
		objs, err := s.List(ctx, k)
		if err != nil {
			return nil, err
		}
		for _, o := range objs {
			size := o.Size
			t := o.Time
			have[o.Key] = true
			r := Run{ID: idForKey(o.Key), Kind: k, Status: StatusSucceeded, Started: o.Time, Finished: &t, Size: &size}
			checked(&r, checks[o.Key])
			s.locate(&r, o.Key)
			out = append(out, r)
		}
	}
	s.mu.Lock()
	cur, last := s.running, s.last
	var cr Run
	if cur != nil {
		cr = cur.runLocked()
	}
	if last != nil && last.Err == nil && last.Duration > 0 {
		for i := range out {
			if out[i].ID == idForKey(last.Key) {
				d := last.Duration
				out[i].Duration = &d
			}
		}
	}
	s.mu.Unlock()
	if cur != nil {
		out = append(out, cr)
	}
	if last != nil && last.Err != nil && (last.Key == "" || !have[last.Key]) {
		out = append(out, s.runFromResult(*last))
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Started.After(out[j].Started) })
	return out, nil
}

// find returns the stored snapshot at key. It returns false when the listing doesn't show it or
// can't be read.
func (s *Service) find(ctx context.Context, key string) (Object, bool) {
	kind := Kind(strings.SplitN(key, "/", 2)[0])
	if !knownKind(kind) {
		return Object{}, false
	}
	objs, err := s.List(ctx, kind)
	if err != nil {
		return Object{}, false
	}
	for _, o := range objs {
		if o.Key == key {
			return o, true
		}
	}
	return Object{}, false
}

// Download is an encrypted snapshot ready to stream.
type Download struct {
	Body io.ReadCloser
	Name string // suggested file name
	Size int64
}

// Open returns the stored, still-encrypted snapshot for a run id. Only keys
// that the listing shows can be fetched, so an id can't reach other objects.
// The server never decrypts. An id it doesn't know gets ErrNotFound, and a run without a stored
// snapshot (running or just ended) gets ErrNotReady. The caller closes the Body.
func (s *Service) Open(ctx context.Context, id string) (Download, error) {
	if strings.HasPrefix(id, "run-") {
		s.mu.Lock()
		cur, last := s.running, s.last
		s.mu.Unlock()
		if (cur != nil && cur.id == id) || (last != nil && last.ID == id) {
			return Download{}, ErrNotReady
		}
		return Download{}, ErrNotFound
	}
	key, ok := keyForID(id)
	if !ok {
		return Download{}, ErrNotFound
	}
	o, ok := s.find(ctx, key)
	if !ok {
		return Download{}, ErrNotFound
	}
	body, err := s.Bucket.Get(ctx, o.Key)
	if err != nil {
		return Download{}, fmt.Errorf("get snapshot: %w", err)
	}
	return Download{Body: body, Name: path.Base(o.Key), Size: o.Size}, nil
}

// Subscription follows one backup's progress (the admin events stream).
type Subscription struct {
	s   *Service
	j   *job // nil for a stored snapshot
	fin *Run // set for a stored snapshot
}

var closedCh = func() chan struct{} { c := make(chan struct{}); close(c); return c }()

// Subscribe follows the backup with id: a running or recently finished run
// ("run-" id) or a stored snapshot. A finished one is Done at once.
// Unknown ids get ErrNotFound.
func (s *Service) Subscribe(ctx context.Context, id string) (*Subscription, error) {
	if strings.HasPrefix(id, "run-") {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.running != nil && s.running.id == id {
			return &Subscription{s: s, j: s.running}, nil
		}
		for _, j := range s.recent {
			if j.id == id {
				return &Subscription{s: s, j: j}, nil
			}
		}
		return nil, ErrNotFound
	}
	key, ok := keyForID(id)
	if !ok {
		return nil, ErrNotFound
	}
	o, ok := s.find(ctx, key)
	if !ok {
		return nil, ErrNotFound
	}
	t, size := o.Time, o.Size
	r := Run{ID: id, Kind: Kind(strings.SplitN(key, "/", 2)[0]), Status: StatusSucceeded, Started: t, Finished: &t, Size: &size}
	s.mu.Lock()
	for _, j := range s.recent {
		if j.result.Key == key && j.result.Err == nil {
			r = s.runFromResult(*j.result)
			r.ID, r.Size = id, &size
		}
	}
	s.mu.Unlock()
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		return nil, err
	}
	checked(&r, checks[key])
	s.locate(&r, key)
	return &Subscription{s: s, fin: &r}, nil
}

// Changed is closed at the next progress notification. Read it before
// Current so no update is missed.
func (u *Subscription) Changed() <-chan struct{} {
	if u.j == nil {
		return closedCh
	}
	u.s.mu.Lock()
	defer u.s.mu.Unlock()
	return u.j.changed
}

// Done is closed when the backup has finished.
func (u *Subscription) Done() <-chan struct{} {
	if u.j == nil {
		return closedCh
	}
	return u.j.finished
}

// Current is the running backup's state now.
func (u *Subscription) Current() Run {
	if u.j == nil {
		return *u.fin
	}
	u.s.mu.Lock()
	defer u.s.mu.Unlock()
	if u.j.result != nil {
		return u.s.runFromResult(*u.j.result)
	}
	return u.j.runLocked()
}

// Final is the finished backup, with its stored id when it succeeded. Call it
// after Done.
func (u *Subscription) Final(ctx context.Context) Run {
	if u.j == nil {
		return *u.fin
	}
	<-u.j.finished
	return u.s.finalRun(ctx, *u.j.result)
}
