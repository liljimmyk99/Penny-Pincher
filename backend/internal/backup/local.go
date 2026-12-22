package backup

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// LocalDir is a Bucket in a folder on the server (BACKUP_DIR, #308). Keys are
// "<kind>/<name>" and map to files below Root.
//
// Put writes to a temporary name in the target folder, syncs it, then renames
// it into place, so a crash or a failed write never leaves a partial snapshot
// under a real name. With a group (BACKUP_GROUP_GID) folders are 0750 and
// files 0640, owned by that group, so a host user in it can copy them over
// SSH without sudo; without one they are 0700 and 0600.
//
// Errors never carry the folder's path (they may reach logs as types only,
// but the rule is simpler kept here): os path errors are reduced to their
// operation and cause.
type LocalDir struct {
	Root string
	GID  int // -1 for none
}

const tmpPrefix = ".tmp-"

// NewLocalDir checks that root exists (creating it if needed) and is writable,
// so the API fails at start-up rather than on the first backup. root must be an absolute path. gid
// is the group that may read the folder, or -1 for none; the API must be allowed to give files to
// that group.
func NewLocalDir(root string, gid int) (*LocalDir, error) {
	if root == "" || !filepath.IsAbs(root) {
		return nil, errors.New("BACKUP_DIR must be an absolute path")
	}
	d := &LocalDir{Root: filepath.Clean(root), GID: gid}
	if err := os.MkdirAll(d.Root, d.dirMode()); err != nil {
		return nil, fmt.Errorf("BACKUP_DIR is not usable: %w", scrub(err))
	}
	f, err := os.CreateTemp(d.Root, tmpPrefix+"probe-*")
	if err != nil {
		return nil, fmt.Errorf("BACKUP_DIR is not writable by the API (uid %d): %w", os.Getuid(), scrub(err))
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	if gid >= 0 {
		if err := os.Chown(d.Root, -1, gid); err != nil {
			return nil, fmt.Errorf("BACKUP_DIR: cannot set group %d (is the API in that group?): %w", gid, scrub(err))
		}
	}
	return d, nil
}

// dirMode is the permission for folders: 0750 with a group, else 0700.
func (d *LocalDir) dirMode() fs.FileMode {
	if d.GID >= 0 {
		return 0o750
	}
	return 0o700
}

// fileMode is the permission for snapshot files: 0640 with a group, else 0600.
func (d *LocalDir) fileMode() fs.FileMode {
	if d.GID >= 0 {
		return 0o640
	}
	return 0o600
}

// scrub drops the path from os errors. It returns the operation and cause of a path or link error,
// and any other err unchanged.
func scrub(err error) error {
	var pe *fs.PathError
	if errors.As(err, &pe) {
		return fmt.Errorf("%s: %w", pe.Op, pe.Err)
	}
	var le *os.LinkError
	if errors.As(err, &le) {
		return fmt.Errorf("%s: %w", le.Op, le.Err)
	}
	return err
}

// Path is the file path of key below Root. Keys must be "<kind>/<name>" with
// no "..", so nothing outside Root can be reached. Any other key gets ErrNotFound.
func (d *LocalDir) Path(key string) (string, error) {
	clean := path.Clean(key)
	if clean != key || strings.HasPrefix(key, "/") || strings.Contains(key, "..") || strings.Count(key, "/") != 1 {
		return "", ErrNotFound
	}
	return filepath.Join(d.Root, filepath.FromSlash(key)), nil
}

// setPerm sets the file or folder at p to mode and, when there is a group, gives it to that group.
func (d *LocalDir) setPerm(p string, mode fs.FileMode) error {
	if err := os.Chmod(p, mode); err != nil {
		return scrub(err)
	}
	if d.GID >= 0 {
		if err := os.Chown(p, -1, d.GID); err != nil {
			return scrub(err)
		}
	}
	return nil
}

// Put stores r under key: temp file, fsync, rename.
func (d *LocalDir) Put(_ context.Context, key string, r io.Reader, _ int64) (err error) {
	dst, err := d.Path(key)
	if err != nil {
		return errors.New("invalid key")
	}
	dir := filepath.Dir(dst)
	if err := os.MkdirAll(dir, d.dirMode()); err != nil {
		return scrub(err)
	}
	if err := d.setPerm(dir, d.dirMode()); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, tmpPrefix+"*")
	if err != nil {
		return scrub(err)
	}
	tmp := f.Name()
	defer func() {
		if err != nil {
			f.Close()
			os.Remove(tmp)
		}
	}()
	if err = d.setPerm(tmp, d.fileMode()); err != nil {
		return err
	}
	if _, err = io.Copy(f, r); err != nil {
		return scrub(err)
	}
	if err = f.Sync(); err != nil {
		return scrub(err)
	}
	if err = f.Close(); err != nil {
		return scrub(err)
	}
	if err = os.Rename(tmp, dst); err != nil {
		return scrub(err)
	}
	if df, e := os.Open(dir); e == nil { // make the rename durable
		df.Sync()
		df.Close()
	}
	return nil
}

// List returns the files below Root whose key starts with prefix. Temporary
// files are skipped. prefix must start with a kind; a kind with no folder yet has no files, which
// is not an error.
func (d *LocalDir) List(_ context.Context, prefix string) ([]Object, error) {
	kind, _, _ := strings.Cut(prefix, "/")
	if kind == "" || strings.Contains(kind, "..") {
		return nil, nil
	}
	entries, err := os.ReadDir(filepath.Join(d.Root, kind))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, scrub(err)
	}
	var out []Object
	for _, e := range entries {
		if !e.Type().IsRegular() || strings.HasPrefix(e.Name(), tmpPrefix) {
			continue
		}
		key := kind + "/" + e.Name()
		if !strings.HasPrefix(key, prefix) {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, Object{Key: key, Size: info.Size()})
	}
	return out, nil
}

// Get opens the file stored under key; the caller closes it. A missing file or an invalid key gets
// ErrNotFound.
func (d *LocalDir) Get(_ context.Context, key string) (io.ReadCloser, error) {
	p, err := d.Path(key)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(p)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, scrub(err)
	}
	return f, nil
}

// Delete removes the file stored under key. A missing file is not an error; an invalid key gets
// ErrNotFound.
func (d *LocalDir) Delete(_ context.Context, key string) error {
	p, err := d.Path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return scrub(err)
	}
	return nil
}
