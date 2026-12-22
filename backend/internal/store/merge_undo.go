package store

import (
	"context"
	"database/sql"
)

// Merge records share one target, so the newest is the latest merge.
const undoMerchantMerge = "merchant_merge"

// mergedRecord is the undo payload of Merge. *Created fields are the created_at
// of the row an id pointed at: SQLite reuses ids, so the id alone isn't enough.
type mergedRecord struct {
	KeepID      int64            `json:"keep_id"`
	KeepCreated string           `json:"keep_created"`
	PrevName    string           `json:"prev_name"`
	NewName     string           `json:"new_name"`
	Merchants   []mergedMerchant `json:"merchants"`
	Expenses    []mergedRow      `json:"expenses"`
	Items       []mergedRow      `json:"items"`
	Trends      []mergedRow      `json:"trends"`
}

type mergedMerchant struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// mergedRow is a row the merge moved off MerchantID. Template items have no
// created_at, so theirs is their template's.
type mergedRow struct {
	ID         int64  `json:"id"`
	CreatedAt  string `json:"created_at"`
	TemplateID int64  `json:"template_id,omitempty"`
	MerchantID int64  `json:"merchant_id"`
}

// recordMerge saves, before a merge writes anything, what UndoMerge needs. keep is the merchant
// that stays, merged the ones folded into it, and name the kept one's new name; all belong to
// userID. It writes in the merge's own tx and returns the undo record's id.
func (m Merchants) recordMerge(ctx context.Context, tx *sql.Tx, userID, keep int64, merged []int64, name string) (int64, error) {
	rec := mergedRecord{KeepID: keep, NewName: name}
	if err := tx.QueryRowContext(ctx, `SELECT name, created_at FROM merchants WHERE id = ? AND user_id = ?`,
		keep, userID).Scan(&rec.PrevName, &rec.KeepCreated); err != nil {
		return 0, err
	}
	in, inArgs := inList(merged)
	args := append([]any{userID}, inArgs...)
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var r mergedMerchant
		err := rows.Scan(&r.ID, &r.Name, &r.CreatedAt, &r.UpdatedAt)
		rec.Merchants = append(rec.Merchants, r)
		return err
	}, `SELECT id, name, created_at, updated_at FROM merchants WHERE user_id = ? AND id IN `+in, args...); err != nil {
		return 0, err
	}
	for _, q := range []struct {
		dst   *[]mergedRow
		query string
	}{
		{&rec.Expenses, `SELECT id, created_at, 0, merchant_id FROM expenses WHERE user_id = ? AND merchant_id IN ` + in},
		{&rec.Items, `SELECT i.id, t.created_at, i.template_id, i.merchant_id FROM template_expense_items i
			JOIN templates t ON t.id = i.template_id AND t.user_id = i.user_id
			WHERE i.user_id = ? AND i.merchant_id IN ` + in},
		{&rec.Trends, `SELECT id, created_at, 0, merchant_id FROM saved_trends WHERE user_id = ? AND merchant_id IN ` + in},
	} {
		if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
			var r mergedRow
			err := rows.Scan(&r.ID, &r.CreatedAt, &r.TemplateID, &r.MerchantID)
			*q.dst = append(*q.dst, r)
			return err
		}, q.query, args...); err != nil {
			return 0, err
		}
	}
	if err := saveUndo(ctx, tx, userID, undoMerchantMerge, 0, rec, m.now()); err != nil {
		return 0, err
	}
	var id int64
	err := tx.QueryRowContext(ctx, `SELECT max(id) FROM undo_records WHERE user_id = ? AND kind = ?`,
		userID, undoMerchantMerge).Scan(&id)
	return id, err
}

// UndoMerge reverses the user's latest merge within UndoWindow, in one
// transaction: the kept merchant gets its name back (unless renamed since), the
// merged ones return, and rows still on the kept merchant move back. Nothing is
// removed. ErrNotFound if there is no such merge, ErrNotLatestBatch if a newer
// one is in effect, ErrRestoreExpired after the window, ErrNameTaken if one of
// the old names is in use again. undoID is what Merge returned to userID. The result counts the
// expenses, refunds and saved trends that moved back.
func (m Merchants) UndoMerge(ctx context.Context, userID, undoID int64) (MergeResult, error) {
	tx, err := m.DB.BeginTx(ctx, nil)
	if err != nil {
		return MergeResult{}, err
	}
	defer tx.Rollback()

	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM undo_records WHERE id = ? AND user_id = ? AND kind = ?)`,
		undoID, userID, undoMerchantMerge).Scan(&exists); err != nil {
		return MergeResult{}, err
	}
	if !exists {
		return MergeResult{}, ErrNotFound
	}
	var rec mergedRecord
	latest, err := loadUndo(ctx, tx, userID, undoMerchantMerge, 0, &rec, m.now())
	if err != nil {
		return MergeResult{}, err
	}
	if latest != undoID {
		return MergeResult{}, ErrNotLatestBatch
	}

	// The kept name goes back first: a merged name may differ from the new one
	// only in case. = on name ignores case, so compare the bytes.
	if _, err := tx.ExecContext(ctx, `UPDATE merchants SET name = ?, updated_at = `+nowSQL+`
		WHERE id = ? AND user_id = ? AND created_at = ? AND name = ? COLLATE BINARY`,
		rec.PrevName, rec.KeepID, userID, rec.KeepCreated, rec.NewName); err != nil {
		return MergeResult{}, mapConstraint(err)
	}
	ids := map[int64]int64{} // old merchant id → restored id
	for _, r := range rec.Merchants {
		// NULL lets SQLite pick an id. Ids are shared by all users.
		res, err := tx.ExecContext(ctx, `INSERT INTO merchants (id, user_id, name, created_at, updated_at)
			VALUES ((SELECT ? WHERE NOT EXISTS (SELECT 1 FROM merchants WHERE id = ?)), ?, ?, ?, ?)`,
			r.ID, r.ID, userID, r.Name, r.CreatedAt, r.UpdatedAt)
		if err != nil {
			return MergeResult{}, mapConstraint(err)
		}
		if ids[r.ID], err = res.LastInsertId(); err != nil {
			return MergeResult{}, err
		}
	}

	var out MergeResult
	for _, u := range []struct {
		rows  []mergedRow
		n     *int64
		query string
	}{
		{rec.Expenses, &out.EntriesChanged, `UPDATE expenses SET merchant_id = ?, updated_at = ` + nowSQL + `
			WHERE id = ? AND user_id = ? AND merchant_id = ? AND created_at = ?`},
		{rec.Items, nil, `UPDATE template_expense_items SET merchant_id = ?
			WHERE id = ? AND user_id = ? AND merchant_id = ?
			AND EXISTS (SELECT 1 FROM templates t WHERE t.id = template_expense_items.template_id
				AND t.user_id = template_expense_items.user_id AND t.created_at = ?)`},
		{rec.Trends, &out.SavedTrendsChanged, `UPDATE saved_trends SET merchant_id = ?
			WHERE id = ? AND user_id = ? AND merchant_id = ? AND created_at = ?`},
	} {
		for _, r := range u.rows {
			res, err := tx.ExecContext(ctx, u.query, ids[r.MerchantID], r.ID, userID, rec.KeepID, r.CreatedAt)
			if err != nil {
				return MergeResult{}, err
			}
			n, err := res.RowsAffected()
			if err != nil {
				return MergeResult{}, err
			}
			if u.n != nil {
				*u.n += n
			}
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM undo_records WHERE id = ? AND user_id = ?`, undoID, userID); err != nil {
		return MergeResult{}, err
	}
	return out, tx.Commit()
}
