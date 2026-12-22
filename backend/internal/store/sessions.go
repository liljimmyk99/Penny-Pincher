package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"strconv"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
)

const tsLayout = "2006-01-02T15:04:05.000Z"

// formatTS returns t in UTC with milliseconds, the format the database stores. The text sorts by
// time.
func formatTS(t time.Time) string { return t.UTC().Format(tsLayout) }

// hashToken returns the SHA-256 of token, which is what the sessions table stores.
func hashToken(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}

// Sessions reads and writes the sessions table. Only the SHA-256 of a token
// is stored, so a copy of the database cannot be used to sign in.
type Sessions struct {
	DB  *sql.DB
	Now func() time.Time // defaults to time.Now
}

// now returns the current time from s.Now, or the real clock when that is nil.
func (s Sessions) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Create starts a session for the user and returns its token (256 random bits,
// shown once) and its expiry. client is "web", "mac" or "unknown". passwordHash is the hash the
// sign-in was checked against: if a reset has replaced it since, no session is made and the error is
// ErrPasswordChanged, so a sign-in with the old password can't outlive the reset.
func (s Sessions) Create(ctx context.Context, userID int64, passwordHash, client string) (token string, expires time.Time, err error) {
	return createSession(ctx, s.DB, userID, passwordHash, client, s.now())
}

type execer interface {
	// ExecContext runs query with args; see database/sql.
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// createSession inserts a session for userID that starts at now and returns its token and expiry.
// db is the database or a transaction; passwordHash and client are as for Sessions.Create.
func createSession(ctx context.Context, db execer, userID int64, passwordHash, client string, now time.Time) (string, time.Time, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", time.Time{}, err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	ts := formatTS(now)
	res, err := db.ExecContext(ctx,
		`INSERT INTO sessions (user_id, token_hash, created_at, last_used_at, client)
		 SELECT id, ?, ?, ?, ? FROM users WHERE id = ? AND password_hash = ?`,
		hashToken(token), ts, ts, client, userID, passwordHash)
	if err != nil {
		return "", time.Time{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", time.Time{}, ErrPasswordChanged
	}
	return token, now.Add(auth.MaxSessionAge), nil
}

// Lookup implements auth.SessionLookup: it finds the session and its user,
// refuses a session older than auth.MaxSessionAge, and records the use. token is the raw bearer
// token. No such session is auth.ErrUnknownSession and one past its age auth.ErrSessionExpired.
func (s Sessions) Lookup(ctx context.Context, token string) (auth.Identity, error) {
	var (
		sid, uid    int64
		created     string
		username    string
		email, name sql.NullString
		role        string
		must        int
		client      string
	)
	err := s.DB.QueryRowContext(ctx,
		`SELECT s.id, s.created_at, s.client, u.id, u.username, u.email, u.display_name, u.role, u.must_change_password
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.token_hash = ?`, hashToken(token)).
		Scan(&sid, &created, &client, &uid, &username, &email, &name, &role, &must)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.Identity{}, auth.ErrUnknownSession
	}
	if err != nil {
		return auth.Identity{}, err
	}
	now := s.now()
	if t, perr := time.Parse(tsLayout, created); perr != nil || now.Sub(t) > auth.MaxSessionAge {
		return auth.Identity{}, auth.ErrSessionExpired
	}
	if _, err := s.DB.ExecContext(ctx, `UPDATE sessions SET last_used_at = ? WHERE id = ?`, formatTS(now), sid); err != nil {
		return auth.Identity{}, err
	}
	id := auth.Identity{
		ID: strconv.FormatInt(uid, 10), Username: username, Role: auth.Role(role),
		MustChangePassword: must == 1, SessionID: sid, SessionClient: client,
	}
	if email.Valid {
		id.Email = &email.String
	}
	if name.Valid {
		id.DisplayName = &name.String
	}
	return id, nil
}

// Revoke signs out one session (this device). It isn't scoped to a user, so sessionID must come
// from the authenticated request. A session that is already gone is not an error.
func (s Sessions) Revoke(ctx context.Context, sessionID int64) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE id = ?`, sessionID)
	return err
}

// RevokeAllForUser signs the user out everywhere. It deletes every session of userID, the current
// one included.
func (s Sessions) RevokeAllForUser(ctx context.Context, userID int64) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE user_id = ?`, userID)
	return err
}

// DeleteExpired removes sessions past their lifetime and returns how many.
func (s Sessions) DeleteExpired(ctx context.Context) (int64, error) {
	res, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE created_at < ?`, formatTS(s.now().Add(-auth.MaxSessionAge)))
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// SessionRow is one of a user's sessions as Settings lists it: only what the
// table stores, never a device, location or IP address.
type SessionRow struct {
	ID         int64
	CreatedAt  time.Time
	EndsAt     time.Time
	LastUsedAt time.Time
	Client     string
}

// List returns the user's sessions that have not expired, newest first. userID is whose sessions to
// return; none is an empty slice.
func (s Sessions) List(ctx context.Context, userID int64) ([]SessionRow, error) {
	rows, err := s.DB.QueryContext(ctx,
		`SELECT id, created_at, last_used_at, client FROM sessions
		  WHERE user_id = ? AND created_at >= ?
		  ORDER BY created_at DESC, id DESC`,
		userID, formatTS(s.now().Add(-auth.MaxSessionAge)))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SessionRow{}
	for rows.Next() {
		var (
			r             SessionRow
			created, used string
		)
		if err := rows.Scan(&r.ID, &created, &used, &r.Client); err != nil {
			return nil, err
		}
		if r.CreatedAt, err = time.Parse(tsLayout, created); err != nil {
			return nil, err
		}
		if r.LastUsedAt, err = time.Parse(tsLayout, used); err != nil {
			return nil, err
		}
		r.EndsAt = r.CreatedAt.Add(auth.MaxSessionAge)
		out = append(out, r)
	}
	return out, rows.Err()
}

// RevokeForUser signs out one of the user's sessions. Another user's session,
// or one that doesn't exist, is ErrNotFound. userID is the caller and sessionID the session to end.
func (s Sessions) RevokeForUser(ctx context.Context, userID, sessionID int64) error {
	res, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE id = ? AND user_id = ?`, sessionID, userID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrNotFound
	}
	return nil
}

// RevokeOthers signs out every session of the user except keep, and returns
// how many were signed out. userID is the caller and keep the id of the session making the request.
func (s Sessions) RevokeOthers(ctx context.Context, userID, keep int64) (int64, error) {
	res, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE user_id = ? AND id <> ?`, userID, keep)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
