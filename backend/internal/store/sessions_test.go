package store

import (
	"context"
	"errors"
	"testing"
)

// A sign-in or password change that checked the old password must not survive a reset that landed
// in between.
func TestOldPasswordLosesToAReset(t *testing.T) {
	db := NewTestDB(t)
	ctx := context.Background()
	uid, err := AddUser(ctx, db, NewUser{Username: "sam", PasswordHash: "old-hash", Role: RoleMember})
	if err != nil {
		t.Fatal(err)
	}
	s := Sessions{DB: db}
	if _, _, err := s.Create(ctx, uid, "old-hash", "web"); err != nil {
		t.Fatal(err)
	}
	if err := SetPassword(ctx, db, uid, "", "reset-hash", true); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Create(ctx, uid, "old-hash", "web"); !errors.Is(err, ErrPasswordChanged) {
		t.Errorf("sign-in with the old hash = %v", err)
	}
	if err := SetPassword(ctx, db, uid, "old-hash", "thief-hash", false); !errors.Is(err, ErrPasswordChanged) {
		t.Errorf("change from the old hash = %v", err)
	}
	var sessions int
	if err := db.QueryRow(`SELECT count(*) FROM sessions WHERE user_id = ?`, uid).Scan(&sessions); err != nil || sessions != 0 {
		t.Errorf("sessions after the reset = %d, %v", sessions, err)
	}
}
