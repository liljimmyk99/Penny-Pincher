package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"
)

// UndoWindow is how long a recorded destructive action can be undone.
const UndoWindow = 10 * time.Minute

// saveUndo records what an action on targetID changed, so it can be undone.
func saveUndo(ctx context.Context, tx *sql.Tx, userID int64, kind string, targetID int64, payload any, now time.Time) error {
	b, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx,
		`INSERT INTO undo_records (user_id, kind, target_id, payload, created_at) VALUES (?, ?, ?, ?, ?)`,
		userID, kind, targetID, string(b), formatTS(now))
	return err
}

// loadUndo reads the user's newest record for targetID into payload and returns
// its id. ErrNotFound if there is none, ErrRestoreExpired past UndoWindow.
func loadUndo(ctx context.Context, tx *sql.Tx, userID int64, kind string, targetID int64, payload any, now time.Time) (int64, error) {
	var (
		id            int64
		body, created string
	)
	err := tx.QueryRowContext(ctx,
		`SELECT id, payload, created_at FROM undo_records
		  WHERE user_id = ? AND kind = ? AND target_id = ? ORDER BY id DESC LIMIT 1`,
		userID, kind, targetID).Scan(&id, &body, &created)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	if created < formatTS(now.Add(-UndoWindow)) {
		return 0, ErrRestoreExpired
	}
	return id, json.Unmarshal([]byte(body), payload)
}

// PurgeUndoRecords removes, for every user, records past UndoWindow.
func PurgeUndoRecords(ctx context.Context, db *sql.DB, now time.Time) (int64, error) {
	res, err := db.ExecContext(ctx, `DELETE FROM undo_records WHERE created_at < ?`, formatTS(now.Add(-UndoWindow)))
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
