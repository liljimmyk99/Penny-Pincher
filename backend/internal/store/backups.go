package store

import (
	"context"
	"database/sql"
)

// Backup verification results (#354). Backups cover the whole database, so
// these rows are the one thing here that isn't scoped by user_id.

// SaveBackupVerification records what the check of the snapshot at key found. db is the database
// being backed up. sha256 is the encrypted file's checksum in hex, and result is "verified" or
// "failed". An earlier result for the same key is replaced.
func SaveBackupVerification(ctx context.Context, db *sql.DB, key, sha256, result string) error {
	_, err := db.ExecContext(ctx,
		`INSERT OR REPLACE INTO backup_verifications (key, sha256, result) VALUES (?, ?, ?)`, key, sha256, result)
	return err
}

// BackupVerifications maps each checked snapshot's key to its result. It reads every row in db; a
// snapshot that was never checked is not in the map.
func BackupVerifications(ctx context.Context, db *sql.DB) (map[string]string, error) {
	rows, err := db.QueryContext(ctx, `SELECT key, result FROM backup_verifications`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var key, result string
		if err := rows.Scan(&key, &result); err != nil {
			return nil, err
		}
		out[key] = result
	}
	return out, rows.Err()
}

// DeleteBackupVerification forgets a pruned snapshot. It removes key's row from db; a key without
// one is not an error.
func DeleteBackupVerification(ctx context.Context, db *sql.DB, key string) error {
	_, err := db.ExecContext(ctx, `DELETE FROM backup_verifications WHERE key = ?`, key)
	return err
}
