package store

import (
	"context"
	"io/fs"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// Sessions that exist before 0008 are 'unknown'.
func TestMigrate0008LeavesOldSessionsUnknown(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrations.FS, "000[1-7]_*.sql")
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
	id, err := AddUser(ctx, db, NewUser{Username: "old", PasswordHash: "!", Role: RoleMember})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO sessions (user_id, token_hash) VALUES (?, x'01')`, id); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	got, err := (Sessions{DB: db}).List(ctx, id)
	if err != nil || len(got) != 1 || got[0].Client != "unknown" {
		t.Fatalf("sessions = %+v, %v", got, err)
	}
}
