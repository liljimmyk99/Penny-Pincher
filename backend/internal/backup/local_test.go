package backup

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// newLocal returns a LocalDir in a new temporary folder, readable by the group gid (-1 for none).
func newLocal(t *testing.T, gid int) *LocalDir {
	t.Helper()
	d, err := NewLocalDir(filepath.Join(t.TempDir(), "backups"), gid)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestLocalDirPutListGetDelete(t *testing.T) {
	ctx := context.Background()
	d := newLocal(t, -1)
	key := "manual/penny-pincher-20261213T101500Z-manual.sqlite.age"
	if err := d.Put(ctx, key, strings.NewReader("cipher"), 6); err != nil {
		t.Fatal(err)
	}
	objs, err := d.List(ctx, "manual/")
	if err != nil || len(objs) != 1 || objs[0].Key != key || objs[0].Size != 6 {
		t.Fatalf("list = %+v, %v", objs, err)
	}
	if objs, _ := d.List(ctx, "weekly/"); len(objs) != 0 {
		t.Fatalf("weekly = %+v", objs)
	}
	rc, err := d.Get(ctx, key)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(rc)
	rc.Close()
	if string(b) != "cipher" {
		t.Fatalf("get = %q", b)
	}
	p, _ := d.Path(key)
	fi, _ := os.Stat(p)
	di, _ := os.Stat(filepath.Dir(p))
	if fi.Mode().Perm() != 0o600 || di.Mode().Perm() != 0o700 {
		t.Fatalf("modes file=%v dir=%v", fi.Mode().Perm(), di.Mode().Perm())
	}
	if err := d.Delete(ctx, key); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Get(ctx, key); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get after delete = %v", err)
	}
	for _, bad := range []string{"../x", "manual/../../x", "/etc/passwd", "a/b/c"} {
		if _, err := d.Get(ctx, bad); err == nil {
			t.Errorf("get %q: want error", bad)
		}
	}
}

func TestLocalDirGroupModes(t *testing.T) {
	gid := os.Getgid() // a group the test process is in, so chown works
	d := newLocal(t, gid)
	key := "weekly/penny-pincher-20261213T101500Z-weekly.sqlite.age"
	if err := d.Put(context.Background(), key, strings.NewReader("x"), 1); err != nil {
		t.Fatal(err)
	}
	p, _ := d.Path(key)
	fi, _ := os.Stat(p)
	di, _ := os.Stat(filepath.Dir(p))
	if fi.Mode().Perm() != 0o640 || di.Mode().Perm() != 0o750 {
		t.Fatalf("modes file=%v dir=%v", fi.Mode().Perm(), di.Mode().Perm())
	}
	if st, ok := fi.Sys().(*syscall.Stat_t); ok && int(st.Gid) != gid {
		t.Fatalf("file gid = %d, want %d", st.Gid, gid)
	}
}

type failAfter struct{ n int }

// Read fills b with a few bytes n times and then fails.
func (f *failAfter) Read(b []byte) (int, error) {
	if f.n <= 0 {
		return 0, errors.New("disk on fire")
	}
	f.n--
	return copy(b, "partial"), nil
}

func TestLocalDirPartialWriteLeavesNoFile(t *testing.T) {
	ctx := context.Background()
	d := newLocal(t, -1)
	key := "manual/penny-pincher-20261213T101500Z-manual.sqlite.age"
	if err := d.Put(ctx, key, &failAfter{n: 3}, 100); err == nil {
		t.Fatal("want error")
	}
	entries, _ := os.ReadDir(filepath.Join(d.Root, "manual"))
	if len(entries) != 0 {
		t.Fatalf("left behind: %v", entries)
	}
	if objs, _ := d.List(ctx, "manual/"); len(objs) != 0 {
		t.Fatalf("list = %+v", objs)
	}
}

func TestNewLocalDirNotWritable(t *testing.T) {
	if os.Getuid() == 0 {
		t.Skip("root can write anywhere")
	}
	root := filepath.Join(t.TempDir(), "ro")
	os.Mkdir(root, 0o500)
	_, err := NewLocalDir(root, -1)
	if err == nil || !strings.Contains(err.Error(), "not writable") || strings.Contains(err.Error(), root) {
		t.Fatalf("err = %v", err)
	}
	if _, err := NewLocalDir("relative", -1); err == nil {
		t.Fatal("relative: want error")
	}
}

// folderService returns a Service that stores in a temporary folder and mirrors to an in-memory
// bucket, with the host path and SSH name set, along with that folder and bucket.
func folderService(t *testing.T) (*Service, *LocalDir, *memBucket) {
	t.Helper()
	s, _, _, _ := newService(t)
	d := newLocal(t, -1)
	m := newMem()
	s.Bucket, s.Mirror = d, m
	s.HostDir, s.SSHHost = "/srv/penny-pincher/backups", "macmini"
	return s, d, m
}

func TestFolderRunPrunesBothAndLocates(t *testing.T) {
	ctx := context.Background()
	s, d, m := folderService(t)
	now := time.Date(2026, 11, 1, 3, 0, 0, 0, time.UTC)
	for i := 0; i < Retention[Weekly]+2; i++ {
		ti := now.Add(time.Duration(i) * time.Hour)
		s.Now = func() time.Time { return ti }
		if _, err := s.Run(ctx, Weekly); err != nil {
			t.Fatal(err)
		}
	}
	local, _ := d.List(ctx, "weekly/")
	mirror, _ := m.List(ctx, "weekly/")
	if len(local) != Retention[Weekly] || len(mirror) != Retention[Weekly] {
		t.Fatalf("local=%d mirror=%d", len(local), len(mirror))
	}
	last := s.LastRun(ctx)
	if last.Status != StatusSucceeded || last.Duration == nil {
		t.Fatalf("last = %+v", last)
	}
	key, _ := keyForID(last.ID)
	if want := filepath.Join(d.Root, key); last.Location != want {
		t.Fatalf("location = %q want %q", last.Location, want)
	}
	if last.HostPath != "/srv/penny-pincher/backups/"+key {
		t.Fatalf("host path = %q", last.HostPath)
	}
	if last.CopyCommand != "scp macmini:'/srv/penny-pincher/backups/"+key+"' ." {
		t.Fatalf("copy = %q", last.CopyCommand)
	}
	runs, _ := s.Runs(ctx)
	for _, r := range runs {
		if r.Location == "" || r.HostPath == "" {
			t.Fatalf("listed run without location: %+v", r)
		}
	}
	// Download reads from the folder.
	dl, err := s.Open(ctx, last.ID)
	if err != nil {
		t.Fatal(err)
	}
	dl.Body.Close()
}

func TestShellQuote(t *testing.T) {
	if got := ShellQuote("/a b/it's"); got != `'/a b/it'\''s'` {
		t.Fatalf("got %s", got)
	}
}

type failPut struct{ memBucket }

// Put always fails, with an error that contains a path.
func (f *failPut) Put(context.Context, string, io.Reader, int64) error {
	return errors.New("open /srv/penny-pincher/backups/manual/x: permission denied")
}

func TestFailedRunHasNoLocationOrPath(t *testing.T) {
	ctx := context.Background()
	s, _, _ := folderService(t)
	s.Bucket = &failPut{memBucket: *newMem()}
	if _, err := s.Run(ctx, Manual); err == nil {
		t.Fatal("want error")
	}
	r := s.LastRun(ctx)
	if r.Status != StatusFailed || r.Location != "" || r.HostPath != "" || r.CopyCommand != "" || strings.Contains(r.Error, "/") {
		t.Fatalf("failed run = %+v", r)
	}
	sub, err := s.Subscribe(ctx, r.ID)
	if err != nil {
		t.Fatal(err)
	}
	if f := sub.Final(ctx); f.Status != StatusFailed || f.Location != "" || f.HostPath != "" {
		t.Fatalf("final = %+v", f)
	}
}

// gatedBucket blocks Put until release is closed, after signalling entered.
type gatedBucket struct {
	*LocalDir
	entered chan struct{}
	release chan struct{}
}

// Put signals entered, waits for release and then stores r, of size bytes, under key in the folder.
func (g *gatedBucket) Put(ctx context.Context, key string, r io.Reader, size int64) error {
	close(g.entered)
	<-g.release
	return g.LocalDir.Put(ctx, key, r, size)
}

func TestProgressPhasesInOrderAndLateSubscriber(t *testing.T) {
	ctx := context.Background()
	s, d, _ := folderService(t)
	g := &gatedBucket{LocalDir: d, entered: make(chan struct{}), release: make(chan struct{})}
	s.Bucket = d
	s.Mirror = g // hold the upload step
	run, err := s.Start(Manual)
	if err != nil {
		t.Fatal(err)
	}
	sub, err := s.Subscribe(ctx, run.ID)
	if err != nil {
		t.Fatal(err)
	}
	var phases []Phase
	seen := func() {
		cur := sub.Current()
		if cur.Phase != "" && (len(phases) == 0 || phases[len(phases)-1] != cur.Phase) {
			phases = append(phases, cur.Phase)
		}
	}
	// Collect step changes until the upload step blocks.
	for done := false; !done; {
		ch := sub.Changed()
		seen()
		select {
		case <-ch:
		case <-g.entered:
			seen()
			done = true
		}
	}
	cur := sub.Current()
	if cur.Phase != PhaseUpload || cur.BytesTotal == nil || *cur.BytesTotal <= 0 {
		t.Fatalf("held run = %+v", cur)
	}
	close(g.release)
	<-sub.Done()
	fin := sub.Final(ctx)
	if fin.Status != StatusSucceeded || strings.HasPrefix(fin.ID, "run-") || fin.Location == "" {
		t.Fatalf("final = %+v", fin)
	}
	want := []Phase{PhaseSnapshot, PhaseEncrypt, PhaseSave, PhaseUpload}
	// Fast steps can be passed before a read; what was seen must be in order.
	idx := 0
	for _, p := range phases {
		for idx < len(want) && want[idx] != p {
			idx++
		}
		if idx == len(want) {
			t.Fatalf("phases out of order: %v", phases)
		}
	}
	if phases[len(phases)-1] != PhaseUpload {
		t.Fatalf("phases = %v", phases)
	}
	// Late subscribers, by run id and by stored id, are done at once.
	for _, id := range []string{run.ID, fin.ID} {
		late, err := s.Subscribe(ctx, id)
		if err != nil {
			t.Fatal(id, err)
		}
		select {
		case <-late.Done():
		default:
			t.Fatalf("%s: not done", id)
		}
		if f := late.Final(ctx); f.ID != fin.ID || f.Location != fin.Location || f.Duration == nil {
			t.Fatalf("%s: final = %+v", id, f)
		}
	}
	if _, err := s.Subscribe(ctx, "run-0-0"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown = %v", err)
	}
	if _, err := s.Subscribe(ctx, "nope"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown = %v", err)
	}
}
