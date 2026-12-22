// Package backup takes encrypted snapshots of the SQLite database
// (AGENTS.md section 8, decisions of 2026-11-06 and #308).
//
// A snapshot is made with VACUUM INTO (a consistent copy of a live WAL
// database), integrity-checked, encrypted to an age public key, saved to a
// folder on the encrypted volume (LocalDir), an S3-compatible bucket, or both,
// and read back to compare SHA-256. The server never holds the private key and never
// decrypts. Nothing here logs data from the database.
package backup

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"filippo.io/age"
	_ "modernc.org/sqlite"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// Kind says why a snapshot was taken; it is also its bucket prefix.
type Kind string

const (
	Weekly  Kind = "weekly"
	Monthly Kind = "monthly"
	Manual  Kind = "manual"
)

// Retention is how many snapshots to keep per kind. Manual snapshots are never
// pruned automatically.
var Retention = map[Kind]int{Weekly: 8, Monthly: 12}

// Verification results (#354).
const (
	Verified    = "verified"
	CheckFailed = "failed"
)

// ErrBusy is returned when a backup is already running.
var ErrBusy = errors.New("a backup is already running")

// Object is a stored snapshot.
type Object struct {
	Key  string
	Size int64
	Time time.Time // from the key, UTC
}

// Bucket is snapshot storage: a folder (LocalDir) or S3. Keys are "<kind>/<name>".
type Bucket interface {
	// Put stores the size bytes of r under key, replacing any object there.
	Put(ctx context.Context, key string, r io.Reader, size int64) error
	// List returns the objects whose key starts with prefix, in no set order. Object.Time is left
	// zero.
	List(ctx context.Context, prefix string) ([]Object, error)
	// Get opens the object at key; the caller closes it. A missing one is an error, from this call
	// or from the first read.
	Get(ctx context.Context, key string) (io.ReadCloser, error)
	// Delete removes the object at key. A missing one is not an error.
	Delete(ctx context.Context, key string) error
}

// Result is the outcome of the most recent run, for the admin status tile.
type Result struct {
	Kind Kind
	Key  string
	At   time.Time
	Err  error // nil on success

	ID       string    // job id, see Run.ID
	Finished time.Time // when the run ended
	Duration time.Duration
}

// Service takes and prunes snapshots.
type Service struct {
	DB *sql.DB
	// Bucket is where snapshots are stored, listed and downloaded from: the
	// folder (LocalDir) when BACKUP_DIR is set, else S3.
	Bucket Bucket
	// Mirror is an extra copy (S3 when both BACKUP_DIR and BACKUP_S3_* are
	// set): written after Bucket as the upload step, and pruned too.
	Mirror Bucket
	// HostDir is BACKUP_DIR's path on the host and SSHHost the SSH name to
	// show (BACKUP_HOST_DIR, BACKUP_SSH_HOST). Both are validated by config.
	HostDir   string
	SSHHost   string
	Recipient age.Recipient
	TempDir   string // where plaintext snapshots briefly live; defaults to os.TempDir()
	Now       func() time.Time

	mu      sync.Mutex
	running *job
	recent  []*job // finished runs, oldest first
	seq     int
	last    *Result
}

// ParseRecipient parses an age public key ("age1..."). Space around s is ignored. Anything else
// that isn't an X25519 public key is an error.
func ParseRecipient(s string) (age.Recipient, error) {
	r, err := age.ParseX25519Recipient(strings.TrimSpace(s))
	if err != nil {
		return nil, fmt.Errorf("invalid BACKUP_AGE_RECIPIENT: %w", err)
	}
	return r, nil
}

// Last returns the most recent run since this process started, or nil.
func (s *Service) Last() *Result {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.last == nil {
		return nil
	}
	r := *s.last
	return &r
}

const stampLayout = "20060102T150405Z"

// keyFor builds "<kind>/penny-pincher-<UTC stamp>-<kind>.sqlite.age". t is when the run started.
func keyFor(kind Kind, t time.Time) string {
	return fmt.Sprintf("%s/penny-pincher-%s-%s.sqlite.age", kind, t.UTC().Format(stampLayout), kind)
}

// parseKey returns the time in key's UTC stamp, and false when the name doesn't follow keyFor's
// format.
func parseKey(key string) (time.Time, bool) {
	name := path.Base(key)
	name = strings.TrimSuffix(name, ".sqlite.age")
	parts := strings.Split(name, "-")
	if len(parts) < 3 {
		return time.Time{}, false
	}
	t, err := time.Parse(stampLayout, parts[len(parts)-2])
	return t, err == nil
}

// Run takes one snapshot of the given kind, stores it, then prunes. It is
// safe to call from several goroutines; a second concurrent call gets ErrBusy. The Result is filled
// in on failure too, and its Err is the error returned.
func (s *Service) Run(ctx context.Context, kind Kind) (Result, error) {
	job, err := s.begin(kind)
	if err != nil {
		return Result{}, err
	}
	res := s.finish(job, ctx)
	return res, res.Err
}

// Start begins a snapshot in the background and returns at once with the
// running job. The outcome shows up in Last and Runs. A second concurrent
// start gets ErrBusy. kind is the prefix it is stored under. The run doesn't depend on a request's
// context, so it outlives the call.
func (s *Service) Start(kind Kind) (Run, error) {
	job, err := s.begin(kind)
	if err != nil {
		return Run{}, err
	}
	s.mu.Lock()
	r := job.runLocked()
	s.mu.Unlock()
	go s.finish(job, context.Background())
	return r, nil
}

// Phase is the step a running backup is on.
type Phase string

const (
	PhaseSnapshot Phase = "snapshot"
	PhaseEncrypt  Phase = "encrypt"
	PhaseSave     Phase = "save"
	PhaseUpload   Phase = "upload" // only with an S3 bucket
	PhasePrune    Phase = "prune"
)

// notifyGap spaces progress notifications within a phase; a phase change is
// always notified at once.
const notifyGap = 250 * time.Millisecond

// job is the running backup. Its progress fields are guarded by Service.mu.
type job struct {
	s    *Service
	kind Kind
	id   string
	at   time.Time

	phase    Phase
	done     int64
	total    int64 // -1: not known
	notified time.Time
	changed  chan struct{} // closed and replaced on each notification
	finished chan struct{} // closed when the run has ended
	result   *Result
}

// runLocked is the job as the admin panel shows it. Callers hold s.mu.
func (j *job) runLocked() Run {
	r := Run{ID: j.id, Kind: j.kind, Status: StatusRunning, Started: j.at, Phase: j.phase}
	if j.phase != "" {
		d := j.done
		r.BytesDone = &d
		if j.total >= 0 {
			t := j.total
			r.BytesTotal = &t
		}
	}
	return r
}

// setPhase moves the job to a new step and notifies at once. p is the step and total its size in
// bytes, or -1 when it isn't known. Bytes done start again at 0.
func (j *job) setPhase(p Phase, total int64) {
	j.s.mu.Lock()
	j.phase, j.done, j.total = p, 0, total
	j.notifyLocked()
	j.s.mu.Unlock()
}

// setDone records progress in the current step, notifying at most every
// notifyGap. done is the step's bytes so far, not an increment.
func (j *job) setDone(done int64) {
	j.s.mu.Lock()
	j.done = done
	if time.Since(j.notified) >= notifyGap {
		j.notifyLocked()
	}
	j.s.mu.Unlock()
}

// notifyLocked wakes everyone waiting on the job's changed channel and replaces it. Callers hold
// s.mu.
func (j *job) notifyLocked() {
	j.notified = time.Now()
	close(j.changed)
	j.changed = make(chan struct{})
}

// begin reserves the single backup slot. It returns the new job of the given kind, or ErrBusy when
// one is already running. The caller must call finish on it.
func (s *Service) begin(kind Kind) (*job, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running != nil {
		return nil, ErrBusy
	}
	at := s.now()
	s.seq++
	j := &job{s: s, kind: kind, at: at, id: fmt.Sprintf("run-%d-%d", at.UnixNano(), s.seq),
		total: -1, changed: make(chan struct{}), finished: make(chan struct{})}
	s.running = j
	return j, nil
}

// recentRuns is how many finished runs are remembered for late subscribers.
const recentRuns = 16

// finish takes the snapshot for j and releases the slot. It returns the outcome, which it also
// keeps as the last result and among the recent runs, and closes j.finished.
func (s *Service) finish(j *job, ctx context.Context) Result {
	start := time.Now()
	key, err := s.run(ctx, j)
	res := Result{Kind: j.kind, Key: key, At: j.at, Err: err, ID: j.id, Finished: s.now(), Duration: time.Since(start)}
	s.mu.Lock()
	s.running = nil
	s.last = &res
	j.result = &res
	s.recent = append(s.recent, j)
	if len(s.recent) > recentRuns {
		s.recent = s.recent[len(s.recent)-recentRuns:]
	}
	close(j.finished)
	s.mu.Unlock()
	return res
}

// now returns the current UTC time from s.Now, or the real clock when that is nil.
func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

// progressReader counts bytes read into the job's current step.
type progressReader struct {
	r io.Reader
	j *job
	n int64
}

// Read reads into b from the wrapped reader and reports the running total to the job.
func (p *progressReader) Read(b []byte) (int, error) {
	n, err := p.r.Read(b)
	if n > 0 {
		p.n += int64(n)
		p.j.setDone(p.n)
	}
	return n, err
}

// run does the work of j: snapshot, integrity check, encrypt, store, read back, mirror and prune.
// The plaintext copy lives in a temporary folder that is removed on return. It returns the key the
// snapshot was stored under, which is "" when it failed before anything was stored. A non-empty key
// with an error means the file is stored but a later step (its check, the mirror or pruning)
// failed.
func (s *Service) run(ctx context.Context, j *job) (string, error) {
	dir, err := os.MkdirTemp(s.TempDir, "snapshot-*")
	if err != nil {
		return "", scrub(err)
	}
	defer os.RemoveAll(dir)

	// snapshot: VACUUM INTO has no progress callback, so the total is the live
	// database's size and a ticker reads the copy's size as it grows.
	var pages, pageSize int64
	s.DB.QueryRowContext(ctx, "PRAGMA page_count").Scan(&pages)
	s.DB.QueryRowContext(ctx, "PRAGMA page_size").Scan(&pageSize)
	total := int64(-1)
	if pages > 0 && pageSize > 0 {
		total = pages * pageSize
	}
	j.setPhase(PhaseSnapshot, total)
	plain := filepath.Join(dir, "snapshot.sqlite")
	stop := make(chan struct{})
	ticked := make(chan struct{})
	go func() {
		defer close(ticked)
		t := time.NewTicker(100 * time.Millisecond)
		defer t.Stop()
		for {
			select {
			case <-stop:
				return
			case <-t.C:
				if st, err := os.Stat(plain); err == nil {
					j.setDone(st.Size())
				}
			}
		}
	}()
	_, err = s.DB.ExecContext(ctx, "VACUUM INTO ?", plain)
	close(stop)
	<-ticked
	if err != nil {
		return "", fmt.Errorf("snapshot database: %w", err)
	}
	pst, err := os.Stat(plain)
	if err != nil {
		return "", scrub(err)
	}
	j.setDone(pst.Size())
	// Checked before encrypting: the server can't open the snapshot afterwards.
	if err := VerifyFile(ctx, plain); err != nil {
		return "", fmt.Errorf("verify snapshot: %w", err)
	}

	j.setPhase(PhaseEncrypt, pst.Size())
	enc := filepath.Join(dir, "snapshot.sqlite.age")
	if err := encryptFile(plain, enc, s.Recipient, j); err != nil {
		return "", scrub(err)
	}
	os.Remove(plain) // plaintext leaves disk as soon as it is encrypted

	sum, err := hashFile(enc)
	if err != nil {
		return "", scrub(err)
	}

	key := keyFor(j.kind, j.at)
	_, local := s.Bucket.(*LocalDir)
	first := PhaseSave
	if !local {
		first = PhaseUpload // S3 only: storing it is the upload
	}
	if err := s.put(ctx, j, first, s.Bucket, key, enc); err != nil {
		return "", fmt.Errorf("store snapshot: %w", err)
	}
	result := Verified
	checkErr := readBack(ctx, s.Bucket, key, sum)
	if checkErr != nil {
		result = CheckFailed
	}
	if err := store.SaveBackupVerification(ctx, s.DB, key, sum, result); err != nil {
		return key, fmt.Errorf("record verification: %w", err)
	}
	if checkErr != nil {
		err := fmt.Errorf("verify stored snapshot: %w", checkErr)
		return key, errors.Join(err, s.dropOlderFailed(ctx, j.kind, key, j.at))
	}
	if s.Mirror != nil {
		if err := s.put(ctx, j, PhaseUpload, s.Mirror, key, enc); err != nil {
			return key, fmt.Errorf("upload snapshot: %w", err)
		}
		// The recorded result stays that of the listed (folder) file.
		if err := readBack(ctx, s.Mirror, key, sum); err != nil {
			return key, fmt.Errorf("verify uploaded snapshot: %w", err)
		}
	}
	j.setPhase(PhasePrune, -1)
	if err := s.Prune(ctx, j.kind); err != nil {
		return key, fmt.Errorf("prune %s snapshots: %w", j.kind, err)
	}
	return key, nil
}

// dropOlderFailed deletes the other snapshots of kind from at's day that failed
// their check, so a schedule retrying all day leaves only the newest, key, for
// inspection. Manual snapshots are never deleted.
func (s *Service) dropOlderFailed(ctx context.Context, kind Kind, key string, at time.Time) error {
	if kind == Manual {
		return nil
	}
	objs, err := s.List(ctx, kind)
	if err != nil {
		return err
	}
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		return err
	}
	for _, o := range objs {
		if o.Key == key || checks[o.Key] != CheckFailed || !sameDay(o.Time, at) {
			continue
		}
		if err := s.Bucket.Delete(ctx, o.Key); err != nil {
			return err
		}
		if err := store.DeleteBackupVerification(ctx, s.DB, o.Key); err != nil {
			return err
		}
	}
	return nil
}

// put uploads the local file to b under key as the step phase of j, reporting progress as it is
// read.
func (s *Service) put(ctx context.Context, j *job, phase Phase, b Bucket, key, file string) error {
	f, err := os.Open(file)
	if err != nil {
		return scrub(err)
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return scrub(err)
	}
	j.setPhase(phase, st.Size())
	pr := &progressReader{r: f, j: j}
	if err := b.Put(ctx, key, pr, st.Size()); err != nil {
		return err
	}
	j.setDone(st.Size())
	return nil
}

// hashFile returns the SHA-256 of the file at path, in hex.
func hashFile(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	return hashReader(f)
}

// hashReader returns the SHA-256 of everything left in r, in hex.
func hashReader(r io.Reader) (string, error) {
	h := sha256.New()
	if _, err := io.Copy(h, r); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// readBack reads the stored snapshot again and compares its SHA-256 with want.
// shortcut: a folder read may come from the page cache, so this catches bad
// writes and truncation, not a disk that fails later. b and key say where the snapshot is stored;
// want is in hex. It returns nil when they match.
func readBack(ctx context.Context, b Bucket, key, want string) error {
	r, err := b.Get(ctx, key)
	if err != nil {
		return err
	}
	defer r.Close()
	got, err := hashReader(r)
	if err != nil {
		return scrub(err)
	}
	if got != want {
		return errors.New("checksum mismatch")
	}
	return nil
}

// encryptFile encrypts the file src to rcpt and writes the result to dst, which must not exist.
// Progress goes to j, which may be nil. A failure can leave a partial dst behind.
func encryptFile(src, dst string, rcpt age.Recipient, j *job) error {
	f, err := os.Open(src)
	if err != nil {
		return err
	}
	defer f.Close()
	var in io.Reader = f
	if j != nil {
		in = &progressReader{r: f, j: j}
	}
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	w, err := age.Encrypt(out, rcpt)
	if err != nil {
		out.Close()
		return err
	}
	if _, err := io.Copy(w, in); err != nil {
		out.Close()
		return err
	}
	if err := w.Close(); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

// Prune deletes the oldest snapshots of kind beyond its retention. A kind without a retention
// (manual) is left alone. The mirror, if any, is pruned by the same rule.
func (s *Service) Prune(ctx context.Context, kind Kind) error {
	keep, ok := Retention[kind]
	if !ok {
		return nil
	}
	objs, err := s.List(ctx, kind)
	if err != nil {
		return err
	}
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		return err
	}
	for _, o := range excess(objs, keep, checks) {
		if err := s.Bucket.Delete(ctx, o.Key); err != nil {
			return err
		}
		if err := store.DeleteBackupVerification(ctx, s.DB, o.Key); err != nil {
			return err
		}
	}
	if s.Mirror == nil {
		return nil
	}
	mobjs, err := listParsed(ctx, s.Mirror, kind)
	if err != nil {
		return err
	}
	for _, o := range excess(mobjs, keep, checks) {
		if err := s.Mirror.Delete(ctx, o.Key); err != nil {
			return err
		}
	}
	return nil
}

// excess is what falls outside retention: everything older than the keep-th
// good snapshot. One that failed its check never takes a good one's place. newestFirst are the
// stored snapshots in that order, keep is how many good ones to retain, and checks maps a key to
// its verification result (a key that isn't there counts as good). It returns the ones to delete,
// or nil.
func excess(newestFirst []Object, keep int, checks map[string]string) []Object {
	good := 0
	for i, o := range newestFirst {
		if good == keep {
			return newestFirst[i:]
		}
		if checks[o.Key] != CheckFailed {
			good++
		}
	}
	return nil
}

// List returns the snapshots of kind, newest first. Objects whose names don't
// parse are ignored (and so never pruned).
func (s *Service) List(ctx context.Context, kind Kind) ([]Object, error) {
	return listParsed(ctx, s.Bucket, kind)
}

// listParsed returns the snapshots of kind in b, newest first, with Time taken from the key.
// Objects whose names don't parse are left out.
func listParsed(ctx context.Context, b Bucket, kind Kind) ([]Object, error) {
	objs, err := b.List(ctx, string(kind)+"/")
	if err != nil {
		return nil, err
	}
	out := objs[:0:0]
	for _, o := range objs {
		if t, ok := parseKey(o.Key); ok {
			o.Time = t
			out = append(out, o)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time.After(out[j].Time) })
	return out, nil
}

// Decrypt writes the plaintext of an age-encrypted snapshot to w using the
// private key. Only restore tooling calls this, never the server. enc is the encrypted snapshot and
// identities the private keys to try. It returns an error when none of them fits or the data is
// damaged; w may then hold part of the output.
func Decrypt(w io.Writer, enc io.Reader, identities ...age.Identity) error {
	r, err := age.Decrypt(enc, identities...)
	if err != nil {
		return fmt.Errorf("decrypt snapshot: %w", err)
	}
	_, err = io.Copy(w, r)
	return err
}

// RestoreFile decrypts the snapshot at src into a new database file at dst
// (which must not exist). Callers should then run VerifyFile. identities are the private keys to
// try. On a decryption error the partial dst is removed.
func RestoreFile(ctx context.Context, src, dst string, identities ...age.Identity) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("create %s (it must not already exist): %w", dst, err)
	}
	if err := Decrypt(out, in, identities...); err != nil {
		out.Close()
		os.Remove(dst)
		return err
	}
	return out.Close()
}

// VerifyFile runs PRAGMA integrity_check on the database at path, without
// changing its data. It isn't opened with mode=ro: SQLite then skips CHECK
// constraints. It returns nil when SQLite answers "ok".
func VerifyFile(ctx context.Context, path string) error {
	db, err := sql.Open("sqlite", "file:"+path+"?mode=rw&_pragma=query_only(1)")
	if err != nil {
		return err
	}
	defer db.Close()
	var res string
	if err := db.QueryRowContext(ctx, "PRAGMA integrity_check").Scan(&res); err != nil {
		return fmt.Errorf("integrity check: %w", err)
	}
	if res != "ok" {
		return fmt.Errorf("integrity check failed: %s", res)
	}
	return nil
}
