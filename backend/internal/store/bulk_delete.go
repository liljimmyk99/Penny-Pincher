package store

import (
	"context"
	"database/sql"
	"encoding/json"
)

// Bulk delete (#357): a batch in the bulk edit history that keeps the deleted
// rows whole, so undo can put them back.

// The actions a batch records.
const (
	BulkActionEdit   = "edit"
	BulkActionDelete = "delete"
)

// BulkDeletion is what a delete removed, or would remove.
type BulkDeletion struct {
	ExpenseCount, ExpenseCents int64
	RefundCount, RefundCents   int64 // cents are negative
	IncomeCount                int64
	Gross, Taxable, Net        int64
	// UnlinkedRefunds are refunds that stay but lose their link.
	UnlinkedRefunds int
	// Items are at most the first MaxBulkItems entries (only Before is set).
	Items []BulkItem
}

// Delete previews (dryRun) or deletes the target's entries in one transaction. t is the target
// among userID's entries, and the result's Deletion counts what goes, in cents. A bad target, an id
// that isn't the user's, or more than MaxBulkEntries matches is a validation error. Matching
// nothing stores no batch.
func (b BulkEdits) Delete(ctx context.Context, userID int64, t BulkTarget, dryRun bool) (BulkResult, error) {
	if err := t.validate(); err != nil {
		return BulkResult{}, err
	}
	tx, err := b.DB.BeginTx(ctx, nil)
	if err != nil {
		return BulkResult{}, err
	}
	defer tx.Rollback()

	entries, err := t.resolve(ctx, tx, userID)
	if err != nil {
		return BulkResult{}, err
	}
	d := &BulkDeletion{Items: []BulkItem{}}
	res := BulkResult{DryRun: dryRun, Matched: len(entries), Changed: len(entries), CreatedMerchants: []string{},
		Items: []BulkItem{}, Problems: []BulkProblem{}, Deletion: d}
	var expIDs, incIDs []int64
	for i, e := range entries {
		v := e.vals
		switch {
		case e.kind == KindIncome:
			incIDs = append(incIDs, e.id)
			d.IncomeCount++
			d.Gross, d.Taxable, d.Net = d.Gross+v.Gross, d.Taxable+v.Taxable, d.Net+v.Net
		case v.Amount < 0:
			expIDs = append(expIDs, e.id)
			d.RefundCount++
			d.RefundCents += v.Amount
		default:
			expIDs = append(expIDs, e.id)
			d.ExpenseCount++
			d.ExpenseCents += v.Amount
		}
		if i < MaxBulkItems {
			d.Items = append(d.Items, BulkItem{Kind: e.kind, ID: e.id, Before: v})
		}
	}
	s, err := snapshotIDs(ctx, tx, userID, expIDs, incIDs)
	if err != nil {
		return BulkResult{}, err
	}
	d.UnlinkedRefunds = len(s.Links)

	if !dryRun && len(entries) > 0 {
		if err := deleteSnapshot(ctx, tx, userID, s); err != nil {
			return BulkResult{}, err
		}
		raw, err := json.Marshal(s)
		if err != nil {
			return BulkResult{}, err
		}
		batch, err := insertBatch(ctx, tx, userID, BulkActionDelete, "[]", len(entries), string(raw))
		if err != nil {
			return BulkResult{}, err
		}
		res.Batch = &batch
	}
	if res.History, err = bulkHistory(ctx, tx, userID); err != nil {
		return BulkResult{}, err
	}
	if dryRun {
		return res, nil
	}
	return res, tx.Commit()
}

// snapshotIDs reads the full rows of the user's entries with these ids. expIDs are expenses and
// incIDs income entries; ids that aren't userID's are left out. It reads in tx.
func snapshotIDs(ctx context.Context, tx *sql.Tx, userID int64, expIDs, incIDs []int64) (applySnapshot, error) {
	const where = ` user_id = ? AND id IN (SELECT value FROM json_each(?))`
	ej, _ := json.Marshal(expIDs)
	ij, _ := json.Marshal(incIDs)
	return takeSnapshot(ctx, tx, userID, where, []any{userID, string(ej)}, where, []any{userID, string(ij)})
}

// deleteSnapshot deletes the snapshot's rows, unlinking the refunds that stay
// as deleting one expense does. s is the snapshot, taken in the same tx, and userID its owner.
func deleteSnapshot(ctx context.Context, tx *sql.Tx, userID int64, s applySnapshot) error {
	for _, l := range s.Links {
		if _, err := tx.ExecContext(ctx, `UPDATE expenses SET refunded_expense_id = NULL, updated_at = `+nowSQL+`
			WHERE id = ? AND user_id = ?`, l.RefundID, userID); err != nil {
			return err
		}
	}
	for _, e := range s.Expenses {
		if _, err := tx.ExecContext(ctx, `DELETE FROM expenses WHERE id = ? AND user_id = ?`, e.ID, userID); err != nil {
			return mapConstraint(err)
		}
	}
	for _, e := range s.Income {
		if _, err := tx.ExecContext(ctx, `DELETE FROM income_entries WHERE id = ? AND user_id = ?`, e.ID, userID); err != nil {
			return mapConstraint(err)
		}
	}
	return nil
}

// deleteBatchSnapshot reads the rows kept by userID's delete batch id, in tx. s is the decoded
// snapshot and raw its stored JSON.
func deleteBatchSnapshot(ctx context.Context, tx *sql.Tx, userID, id int64) (s applySnapshot, raw string, err error) {
	if err = tx.QueryRowContext(ctx, `SELECT snapshot FROM bulk_edits WHERE id = ? AND user_id = ?`,
		id, userID).Scan(&raw); err != nil {
		return s, "", err
	}
	return s, raw, json.Unmarshal([]byte(raw), &s)
}

// saveBatchSnapshot replaces the rows kept by userID's delete batch id with s, in tx.
func saveBatchSnapshot(ctx context.Context, tx *sql.Tx, userID, id int64, s applySnapshot) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE bulk_edits SET snapshot = ? WHERE id = ? AND user_id = ?`,
		string(raw), id, userID)
	return err
}

// undoDelete puts a delete batch's rows back. A row that gets a new id has its
// references in the history rewritten. id is the batch and userID its owner. It works in tx and
// returns how many entries came back and how many could not.
func undoDelete(ctx context.Context, tx *sql.Tx, userID, id int64) (restored, skipped int, err error) {
	s, raw, err := deleteBatchSnapshot(ctx, tx, userID, id)
	if err != nil {
		return 0, 0, err
	}
	exp, inc, err := restoreSnapshot(ctx, tx, userID, raw)
	if err != nil {
		return 0, 0, err
	}
	moved := movedIDs{expense: map[rowRef]int64{}, income: map[rowRef]int64{}}
	for _, e := range s.Expenses {
		if n, ok := exp[e.ID]; ok && n != e.ID {
			moved.expense[rowRef{e.ID, e.CreatedAt}] = n
		}
	}
	for _, e := range s.Income {
		if n, ok := inc[e.ID]; ok && n != e.ID {
			moved.income[rowRef{e.ID, e.CreatedAt}] = n
		}
	}
	if err := moved.rewrite(ctx, tx, userID); err != nil {
		return 0, 0, err
	}
	restored = len(exp) + len(inc)
	return restored, len(s.Expenses) + len(s.Income) - restored, nil
}

// redoDelete deletes the batch's rows again, keeping them as they are now.
// Rows deleted since are skipped and leave the batch. id is the batch and userID its owner. It
// works in tx and returns how many entries were deleted and how many were skipped.
func redoDelete(ctx context.Context, tx *sql.Tx, userID, id int64) (deleted, skipped int, err error) {
	old, _, err := deleteBatchSnapshot(ctx, tx, userID, id)
	if err != nil {
		return 0, 0, err
	}
	// same reports whether the row in table is still the one the batch kept: ids can be reused, so
	// created must match too.
	same := func(table string, id int64, created string) (ok bool, err error) {
		err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+table+`
			WHERE id = ? AND user_id = ? AND created_at = ?)`, id, userID, created).Scan(&ok)
		return ok, err
	}
	var expIDs, incIDs []int64
	for _, e := range old.Expenses {
		ok, err := same("expenses", e.ID, e.CreatedAt)
		if err != nil {
			return 0, 0, err
		}
		if ok {
			expIDs = append(expIDs, e.ID)
		}
	}
	for _, e := range old.Income {
		ok, err := same("income_entries", e.ID, e.CreatedAt)
		if err != nil {
			return 0, 0, err
		}
		if ok {
			incIDs = append(incIDs, e.ID)
		}
	}
	s, err := snapshotIDs(ctx, tx, userID, expIDs, incIDs)
	if err != nil {
		return 0, 0, err
	}
	if err := deleteSnapshot(ctx, tx, userID, s); err != nil {
		return 0, 0, err
	}
	if err := saveBatchSnapshot(ctx, tx, userID, id, s); err != nil {
		return 0, 0, err
	}
	deleted = len(s.Expenses) + len(s.Income)
	return deleted, len(old.Expenses) + len(old.Income) - deleted, nil
}

type rowRef struct {
	id      int64
	created string
}

// movedIDs maps rows that came back under a new id.
type movedIDs struct{ expense, income map[rowRef]int64 }

// rewrite points every stored batch of the user at the new ids. It writes in tx, and userID is the
// owner of the batches.
func (m movedIDs) rewrite(ctx context.Context, tx *sql.Tx, userID int64) error {
	if len(m.expense) == 0 && len(m.income) == 0 {
		return nil
	}
	for kind, ids := range map[string]map[rowRef]int64{KindExpense: m.expense, KindIncome: m.income} {
		for old, id := range ids {
			if _, err := tx.ExecContext(ctx, `UPDATE bulk_edit_entries SET entry_id = ?
				WHERE user_id = ? AND kind = ? AND entry_id = ? AND entry_created = ?`,
				id, userID, kind, old.id, old.created); err != nil {
				return err
			}
		}
	}
	var batches []int64
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var id int64
		err := rows.Scan(&id)
		batches = append(batches, id)
		return err
	}, `SELECT id FROM bulk_edits WHERE user_id = ? AND action = 'delete'`, userID); err != nil {
		return err
	}
	for _, batch := range batches {
		s, _, err := deleteBatchSnapshot(ctx, tx, userID, batch)
		if err != nil {
			return err
		}
		own := map[int64]int64{} // this snapshot's own expenses that moved
		for i, e := range s.Expenses {
			if id, ok := m.expense[rowRef{e.ID, e.CreatedAt}]; ok {
				own[e.ID], s.Expenses[i].ID = id, id
			}
		}
		for i, e := range s.Income {
			if id, ok := m.income[rowRef{e.ID, e.CreatedAt}]; ok {
				s.Income[i].ID = id
			}
		}
		for i, e := range s.Expenses {
			if e.RefundedID == nil || e.RefundedCreated == nil {
				continue
			}
			if id, ok := m.expense[rowRef{*e.RefundedID, *e.RefundedCreated}]; ok {
				s.Expenses[i].RefundedID = &id
			}
		}
		for i, l := range s.Links {
			if id, ok := own[l.ExpenseID]; ok {
				s.Links[i].ExpenseID = id
			}
			if id, ok := m.expense[rowRef{l.RefundID, l.RefundCreated}]; ok {
				s.Links[i].RefundID = id
			}
		}
		if err := saveBatchSnapshot(ctx, tx, userID, batch, s); err != nil {
			return err
		}
	}
	return nil
}
