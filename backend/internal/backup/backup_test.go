package backup

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"filippo.io/age"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// memBucket is an in-memory Bucket.
type memBucket struct {
	mu   sync.Mutex
	objs map[string][]byte
}

// newMem returns an empty in-memory bucket.
func newMem() *memBucket { return &memBucket{objs: map[string][]byte{}} }

// Put keeps a copy of everything in r under key.
func (m *memBucket) Put(_ context.Context, key string, r io.Reader, _ int64) error {
	b, err := io.ReadAll(r)
	m.mu.Lock()
	m.objs[key] = b
	m.mu.Unlock()
	return err
}

// List returns the objects whose key starts with prefix, sorted by key.
func (m *memBucket) List(_ context.Context, prefix string) ([]Object, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Object
	for k, v := range m.objs {
		if strings.HasPrefix(k, prefix) {
			out = append(out, Object{Key: k, Size: int64(len(v))})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out, nil
}

// Get returns the object at key, or an empty reader when there is none.
func (m *memBucket) Get(_ context.Context, key string) (io.ReadCloser, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return io.NopCloser(strings.NewReader(string(m.objs[key]))), nil
}

// Delete removes the object at key, if there is one.
func (m *memBucket) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	delete(m.objs, key)
	m.mu.Unlock()
	return nil
}

// newService returns a Service on a migrated database with one user, its in-memory bucket, the
// private key that opens its snapshots, and the clock it reads, which a test can move. The clock
// starts at 03:00 UTC on 2026-11-01, a Sunday and the 1st.
func newService(t *testing.T) (*Service, *memBucket, *age.X25519Identity, *time.Time) {
	t.Helper()
	db, err := store.Open(filepath.Join(t.TempDir(), "live.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if err := store.Migrate(context.Background(), db); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO users (username, password_hash, role) VALUES ('user-1', 'h', 'member')`); err != nil {
		t.Fatal(err)
	}
	id, err := age.GenerateX25519Identity()
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 1, 3, 0, 0, 0, time.UTC)
	b := newMem()
	return &Service{DB: db, Bucket: b, Recipient: id.Recipient(), TempDir: t.TempDir(), Now: func() time.Time { return now }}, b, id, &now
}

func TestSnapshotRestoresToSameData(t *testing.T) {
	ctx := context.Background()
	s, b, id, _ := newService(t)
	res, err := s.Run(ctx, Manual)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(res.Key, "manual/") || !strings.HasSuffix(res.Key, ".sqlite.age") {
		t.Fatalf("key %q", res.Key)
	}
	enc := b.objs[res.Key]
	if strings.Contains(string(enc), "SQLite format") {
		t.Fatal("stored snapshot is not encrypted")
	}
	src := filepath.Join(t.TempDir(), "snap.age")
	os.WriteFile(src, enc, 0o600)
	dst := filepath.Join(t.TempDir(), "restored.db")
	if err := RestoreFile(ctx, src, dst, id); err != nil {
		t.Fatal(err)
	}
	if err := VerifyFile(ctx, dst); err != nil {
		t.Fatal(err)
	}
	rdb, err := store.Open(dst)
	if err != nil {
		t.Fatal(err)
	}
	defer rdb.Close()
	var uid string
	var cats int
	if err := rdb.QueryRow(`SELECT username FROM users`).Scan(&uid); err != nil || uid != "user-1" {
		t.Fatalf("uid %q, %v", uid, err)
	}
	if err := rdb.QueryRow(`SELECT count(*) FROM categories`).Scan(&cats); err != nil || cats == 0 {
		t.Fatalf("categories %d, %v", cats, err)
	}
	if err := RestoreFile(ctx, src, dst, id); err == nil {
		t.Fatal("restore must refuse to overwrite an existing file")
	}
	other, _ := age.GenerateX25519Identity()
	if err := RestoreFile(ctx, src, filepath.Join(t.TempDir(), "x.db"), other); err == nil {
		t.Fatal("wrong key must not decrypt")
	}
	if s.Last() == nil || s.Last().Err != nil {
		t.Fatalf("last = %+v", s.Last())
	}
}

func TestRetention(t *testing.T) {
	ctx := context.Background()
	s, b, _, now := newService(t)
	b.objs["weekly/not-a-snapshot.txt"] = []byte("x")
	for i := 0; i < 11; i++ {
		*now = time.Date(2026, 1, 4, 3, 0, 0, 0, time.UTC).AddDate(0, 0, 7*i)
		if _, err := s.Run(ctx, Weekly); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 15; i++ {
		*now = time.Date(2025, 1, 1, 3, 0, 0, 0, time.UTC).AddDate(0, i, 0)
		if _, err := s.Run(ctx, Monthly); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 15; i++ {
		*now = time.Date(2026, 5, 1, 3, 0, i, 0, time.UTC)
		if _, err := s.Run(ctx, Manual); err != nil {
			t.Fatal(err)
		}
	}
	w, _ := s.List(ctx, Weekly)
	m, _ := s.List(ctx, Monthly)
	n, _ := s.List(ctx, Manual)
	if len(w) != 8 || len(m) != 12 || len(n) != 15 {
		t.Fatalf("weekly %d monthly %d manual %d", len(w), len(m), len(n))
	}
	if !w[0].Time.After(w[7].Time) || w[0].Time.Month() != time.March {
		t.Fatalf("kept the wrong ones: newest %v oldest %v", w[0].Time, w[7].Time)
	}
	if _, ok := b.objs["weekly/not-a-snapshot.txt"]; !ok {
		t.Fatal("unrelated object was pruned")
	}
}

func TestDue(t *testing.T) {
	ctx := context.Background()
	s, _, _, now := newService(t)
	at := func(y int, mo time.Month, d, h int) time.Time { return time.Date(y, mo, d, h, 0, 0, 0, time.UTC) }
	check := func(when time.Time, want ...Kind) {
		t.Helper()
		got, err := s.due(ctx, when)
		if err != nil || len(got) != len(want) {
			t.Fatalf("%v: got %v, %v want %v", when, got, err, want)
		}
		for i := range want {
			if got[i] != want[i] {
				t.Fatalf("%v: got %v want %v", when, got, want)
			}
		}
	}
	check(at(2026, 11, 3, 12))                 // Tuesday, not the 1st
	check(at(2026, 11, 8, 2))                  // Sunday before the run hour
	check(at(2026, 11, 8, 3), Weekly)          // Sunday
	check(at(2026, 11, 1, 5), Weekly, Monthly) // Sunday the 1st
	*now = at(2026, 11, 8, 3)
	if _, err := s.Run(ctx, Weekly); err != nil {
		t.Fatal(err)
	}
	check(at(2026, 11, 8, 9)) // already taken today
	check(at(2026, 11, 15, 3), Weekly)
}

// TestDueRetriesFailedCheck: a snapshot that failed its check isn't that day's
// snapshot, retries leave one failed file, and a good one ends them.
func TestDueRetriesFailedCheck(t *testing.T) {
	ctx := context.Background()
	s, b, _, now := newService(t)
	*now = time.Date(2026, 11, 8, 3, 0, 0, 0, time.UTC) // Sunday
	isDue := func() bool {
		t.Helper()
		kinds, err := s.due(ctx, *now)
		if err != nil {
			t.Fatal(err)
		}
		return len(kinds) == 1 && kinds[0] == Weekly
	}

	s.Bucket = corruptBucket{b}
	manual, err := s.Run(ctx, Manual)
	if err == nil {
		t.Fatal("manual: want a failed check")
	}
	var bad Result
	for i := 0; i < 3; i++ {
		if !isDue() {
			t.Fatalf("after %d failed checks: want weekly due", i)
		}
		if bad, err = s.Run(ctx, Weekly); err == nil {
			t.Fatal("want a failed check")
		}
		*now = now.Add(15 * time.Minute)
	}
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		t.Fatal(err)
	}
	if len(b.objs) != 2 || len(checks) != 2 || b.objs[bad.Key] == nil || b.objs[manual.Key] == nil {
		t.Fatalf("want the manual and the newest weekly file: %d objects, checks %v", len(b.objs), checks)
	}

	s.Bucket = b
	if !isDue() {
		t.Fatal("want weekly due until a check passes")
	}
	if _, err := s.Run(ctx, Weekly); err != nil {
		t.Fatal(err)
	}
	*now = now.Add(15 * time.Minute)
	if isDue() {
		t.Fatal("a good snapshot must not be repeated")
	}
	if b.objs[bad.Key] == nil {
		t.Fatal("the last failed file stays for inspection")
	}
}

// TestDueCountsGoodFileOfFailedRun: when only the upload or prune step failed,
// the stored file is good, so the schedule doesn't take another.
func TestDueCountsGoodFileOfFailedRun(t *testing.T) {
	ctx := context.Background()
	for name, breakRun := range map[string]func(*Service, *memBucket){
		"upload":        func(s *Service, _ *memBucket) { s.Mirror = &failPut{memBucket: *newMem()} },
		"upload verify": func(s *Service, _ *memBucket) { s.Mirror = corruptBucket{newMem()} },
		"prune":         func(s *Service, b *memBucket) { s.Bucket = failList{b} },
	} {
		t.Run(name, func(t *testing.T) {
			s, b, _, now := newService(t)
			*now = time.Date(2026, 11, 8, 3, 0, 0, 0, time.UTC) // Sunday
			breakRun(s, b)
			if _, err := s.Run(ctx, Weekly); err == nil {
				t.Fatal("want a failed run")
			}
			s.Bucket = b
			if kinds, err := s.due(ctx, *now); err != nil || len(kinds) != 0 {
				t.Fatalf("due = %v, %v; want none", kinds, err)
			}
		})
	}
}

// failList can't be listed, so pruning fails.
type failList struct{ *memBucket }

// List always fails.
func (failList) List(context.Context, string) ([]Object, error) {
	return nil, errors.New("list failed")
}

func TestBusy(t *testing.T) {
	ctx := context.Background()
	s, _, _, _ := newService(t)
	s.running = &job{}
	if _, err := s.Run(ctx, Manual); err != ErrBusy {
		t.Fatalf("got %v", err)
	}
}

func TestNextRunTimes(t *testing.T) {
	at := func(y, m, d, h int) time.Time { return time.Date(y, time.Month(m), d, h, 0, 0, 0, time.UTC) }
	cases := []struct{ now, weekly, monthly time.Time }{
		{at(2026, 11, 6, 12), at(2026, 11, 8, 3), at(2026, 12, 1, 3)}, // Friday
		{at(2026, 11, 8, 2), at(2026, 11, 8, 3), at(2026, 12, 1, 3)},  // Sunday before run
		{at(2026, 11, 8, 3), at(2026, 11, 15, 3), at(2026, 12, 1, 3)}, // Sunday at run time
		{at(2026, 11, 1, 2), at(2026, 11, 1, 3), at(2026, 11, 1, 3)},  // the 1st (a Sunday) before run
		{at(2026, 12, 31, 23), at(2027, 1, 3, 3), at(2027, 1, 1, 3)},  // year boundary
	}
	for _, c := range cases {
		if got := NextWeekly(c.now); !got.Equal(c.weekly) {
			t.Errorf("NextWeekly(%v) = %v, want %v", c.now, got, c.weekly)
		}
		if got := NextMonthly(c.now); !got.Equal(c.monthly) {
			t.Errorf("NextMonthly(%v) = %v, want %v", c.now, got, c.monthly)
		}
	}
}

// corruptBucket returns different bytes than were stored.
type corruptBucket struct{ *memBucket }

// Get returns bytes that never match what was stored.
func (c corruptBucket) Get(context.Context, string) (io.ReadCloser, error) {
	return io.NopCloser(strings.NewReader("garbage")), nil
}

func TestVerification(t *testing.T) {
	ctx := context.Background()
	s, b, _, now := newService(t)
	res, err := s.Run(ctx, Weekly)
	if err != nil {
		t.Fatal(err)
	}
	runs, err := s.Runs(ctx)
	if err != nil || len(runs) != 1 || runs[0].Verification != Verified || runs[0].Status != StatusSucceeded {
		t.Fatalf("runs %+v, %v", runs, err)
	}

	// A bad read-back fails the run and shows as failed.
	s.Bucket = corruptBucket{b}
	*now = now.AddDate(0, 0, 7)
	bad, err := s.Run(ctx, Weekly)
	if err == nil {
		t.Fatal("checksum mismatch must fail the run")
	}
	if r := s.LastRun(ctx); r.Status != StatusFailed || r.Verification != CheckFailed {
		t.Fatalf("last %+v", r)
	}
	runs, _ = s.Runs(ctx)
	if len(runs) != 2 || runs[0].Status != StatusFailed || runs[0].Verification != CheckFailed {
		t.Fatalf("runs %+v", runs)
	}

	// The failed file takes no retention slot: the first one survives until
	// there are Retention good ones newer than it. Pruning forgets rows.
	s.Bucket = b
	for i := 1; i < Retention[Weekly]; i++ {
		*now = now.AddDate(0, 0, 7)
		if _, err := s.Run(ctx, Weekly); err != nil {
			t.Fatal(err)
		}
	}
	if b.objs[res.Key] == nil || b.objs[bad.Key] == nil {
		t.Fatal("a failed snapshot must not push out a good one")
	}
	*now = now.AddDate(0, 0, 7)
	if _, err := s.Run(ctx, Weekly); err != nil {
		t.Fatal(err)
	}
	checks, err := store.BackupVerifications(ctx, s.DB)
	if err != nil {
		t.Fatal(err)
	}
	if len(checks) != Retention[Weekly] || len(b.objs) != Retention[Weekly] || checks[res.Key] != "" || checks[bad.Key] != "" {
		t.Fatalf("objects %d, checks %v", len(b.objs), checks)
	}
}

func TestIntegrityFailureSavesNothing(t *testing.T) {
	ctx := context.Background()
	s, b, _, _ := newService(t)
	// A row that breaks a CHECK constraint: VACUUM INTO copies it, and
	// integrity_check reports it.
	c, err := s.DB.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{`PRAGMA ignore_check_constraints=1`, `UPDATE users SET role='nobody'`, `PRAGMA ignore_check_constraints=0`} {
		if _, err := c.ExecContext(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	c.Close()
	b.objs["weekly/penny-pincher-20200101T000000Z-weekly.sqlite.age"] = []byte("old")
	if _, err := s.Run(ctx, Weekly); err == nil || !strings.Contains(err.Error(), "integrity check") {
		t.Fatalf("err = %v", err)
	}
	if len(b.objs) != 1 {
		t.Fatalf("nothing may be saved or pruned: %d objects", len(b.objs))
	}
}
