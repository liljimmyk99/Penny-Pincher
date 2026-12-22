package store

import (
	"context"
	"database/sql"
)

// DeletedCounts is how many rows DeleteAllData removed. Counts only.
type DeletedCounts struct {
	Expenses      int64 // expenses and refunds
	IncomeEntries int64
	Templates     int64 // live templates; ones waiting for undo go too
	Merchants     int64
	SavedTrends   int64
	Imports       int64
}

// DeleteAllData removes, in one transaction, every expense, income entry,
// template (with its items), template apply, merchant, saved trend,
// undo record and import of the user (Settings › Data › Danger zone). The login, sessions,
// categories, income sources and preferences stay. It refuses with
// ErrImportInProgress while an import is running, since its goroutine would
// keep writing. db is the open database and userID the account whose data goes. It returns the
// number of rows removed per kind.
func DeleteAllData(ctx context.Context, db *sql.DB, userID int64) (DeletedCounts, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return DeletedCounts{}, err
	}
	defer tx.Rollback()

	var running bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM imports WHERE user_id = ? AND status = 'running')`, userID).Scan(&running); err != nil {
		return DeletedCounts{}, err
	}
	if running {
		return DeletedCounts{}, ErrImportInProgress
	}

	var c DeletedCounts
	if err := tx.QueryRowContext(ctx,
		`SELECT count(*) FROM templates WHERE user_id = ? AND deleted_at IS NULL`, userID).Scan(&c.Templates); err != nil {
		return DeletedCounts{}, err
	}
	// Entries first: they reference merchants, applies and imports.
	for _, d := range []struct {
		table string
		n     *int64
	}{
		{"expenses", &c.Expenses},
		{"income_entries", &c.IncomeEntries},
		{"saved_trends", &c.SavedTrends},
		{"bulk_edits", nil}, // snapshots go by cascade
		{"undo_records", nil},
		{"templates", nil}, // items go by cascade
		{"template_applies", nil},
		{"merchants", &c.Merchants},
		{"imports", &c.Imports}, // rows and issues go by cascade
	} {
		res, err := tx.ExecContext(ctx, `DELETE FROM `+d.table+` WHERE user_id = ?`, userID)
		if err != nil {
			return DeletedCounts{}, err
		}
		if d.n != nil {
			if *d.n, err = res.RowsAffected(); err != nil {
				return DeletedCounts{}, err
			}
		}
	}
	return c, tx.Commit()
}
