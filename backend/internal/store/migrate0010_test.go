package store

import (
	"context"
	"io/fs"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// 0010 backfills last_active_at from the sessions, and it outlives them.
func TestMigrate0010LastActive(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrations.FS, "000[1-9]_*.sql")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	for _, n := range names {
		b, err := migrations.FS.ReadFile(n)
		if err != nil {
			t.Fatal(err)
		}
		old[n] = &fstest.MapFile{Data: b}
	}
	if err := migrate(ctx, db, old); err != nil {
		t.Fatal(err)
	}
	var ids [2]int64
	for i, name := range []string{"used", "never"} {
		if ids[i], err = AddUser(ctx, db, NewUser{Username: name, PasswordHash: "!", Role: RoleMember}); err != nil {
			t.Fatal(err)
		}
	}
	for i, used := range []string{"2026-03-02T00:00:00.000Z", "2026-03-01T00:00:00.000Z"} {
		if _, err := db.Exec(`INSERT INTO sessions (user_id, token_hash, last_used_at) VALUES (?, ?, ?)`, ids[0], []byte{byte(i)}, used); err != nil {
			t.Fatal(err)
		}
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	lastActive := func(id int64) string {
		u, err := GetUserRow(ctx, db, id)
		if err != nil {
			t.Fatal(err)
		}
		if u.LastActiveAt == nil {
			return ""
		}
		return *u.LastActiveAt
	}
	if got, none := lastActive(ids[0]), lastActive(ids[1]); got != "2026-03-02T00:00:00.000Z" || none != "" {
		t.Fatalf("backfill = %q, %q", got, none)
	}

	now := time.Date(2026, 4, 1, 12, 0, 0, 0, time.UTC)
	s := Sessions{DB: db, Now: func() time.Time { return now }}
	var hash string
	if err := db.QueryRow(`SELECT password_hash FROM users WHERE id = ?`, ids[1]).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	token, _, err := s.Create(ctx, ids[1], hash, "web")
	if err != nil {
		t.Fatal(err)
	}
	if got := lastActive(ids[1]); got != formatTS(now) {
		t.Fatalf("after sign-in = %q", got)
	}
	now = now.Add(time.Hour)
	if _, err := s.Lookup(ctx, token); err != nil {
		t.Fatal(err)
	}
	if err := s.RevokeAllForUser(ctx, ids[1]); err != nil {
		t.Fatal(err)
	}
	if got := lastActive(ids[1]); got != formatTS(now) {
		t.Fatalf("after use and sign-out = %q", got)
	}
}
