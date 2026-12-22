package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

// The entries a replace_month apply deleted, stored as JSON on the apply so
// Undo can put them back. A *Created field is the created_at of the row an id
// pointed at: SQLite reuses ids, so the id alone does not identify a row.

type applySnapshot struct {
	Expenses []snapExpense `json:"expenses,omitempty"`
	Income   []snapIncome  `json:"income,omitempty"`
	// Refunds outside the month that pointed at one of Expenses.
	Links []snapLink `json:"links,omitempty"`
}

type snapExpense struct {
	ID              int64   `json:"id"`
	CategoryID      int64   `json:"category_id"`
	CategoryCreated string  `json:"category_created"`
	MerchantID      int64   `json:"merchant_id"`
	MerchantCreated string  `json:"merchant_created"`
	Merchant        string  `json:"merchant"`
	Date            string  `json:"date"`
	Amount          int64   `json:"amount_cents"`
	Note            *string `json:"note"`
	RefundedID      *int64  `json:"refunded_id"`
	RefundedCreated *string `json:"refunded_created"`
	Confirmed       bool    `json:"confirmed"`
	ApplyID         *int64  `json:"apply_id"`
	ImportID        *int64  `json:"import_id"`
	CreatedAt       string  `json:"created_at"`
	UpdatedAt       string  `json:"updated_at"`
	LabelIDs        []int64 `json:"label_ids,omitempty"`
}

type snapIncome struct {
	ID            int64   `json:"id"`
	SourceID      int64   `json:"source_id"`
	SourceCreated string  `json:"source_created"`
	Date          string  `json:"date"`
	Gross         int64   `json:"gross_cents"`
	Taxable       int64   `json:"gross_taxable_cents"`
	Net           int64   `json:"net_cents"`
	Note          *string `json:"note"`
	Confirmed     bool    `json:"confirmed"`
	ApplyID       *int64  `json:"apply_id"`
	ImportID      *int64  `json:"import_id"`
	CreatedAt     string  `json:"created_at"`
	UpdatedAt     string  `json:"updated_at"`
}

type snapLink struct {
	RefundID      int64  `json:"refund_id"`
	RefundCreated string `json:"refund_created"`
	ExpenseID     int64  `json:"expense_id"`
}

// takeSnapshot reads the full rows matching the two conditions, and the links
// of refunds outside the selection into it. expWhere is the SQL condition on expenses with its
// arguments in expArgs, and incWhere and incArgs are the same for income entries. Each condition
// must itself limit the rows to userID. Nothing is changed; tx is only read.
func takeSnapshot(ctx context.Context, tx *sql.Tx, userID int64, expWhere string, expArgs []any,
	incWhere string, incArgs []any) (s applySnapshot, err error) {
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var e snapExpense
		var labels string
		err := rows.Scan(&e.ID, &e.CategoryID, &e.CategoryCreated, &e.MerchantID, &e.MerchantCreated, &e.Merchant,
			&e.Date, &e.Amount, &e.Note, &e.RefundedID, &e.RefundedCreated, &e.Confirmed, &e.ApplyID, &e.ImportID,
			&e.CreatedAt, &e.UpdatedAt, &labels)
		e.LabelIDs = parseIDs(labels)
		s.Expenses = append(s.Expenses, e)
		return err
	}, `SELECT e.id, e.category_id, c.created_at, e.merchant_id, m.created_at, m.name, e.occurred_on, e.amount_cents,
		e.note, e.refunded_expense_id, o.created_at, e.confirmed, e.template_apply_id, e.import_id,
		e.created_at, e.updated_at,
		COALESCE((SELECT group_concat(label_id) FROM expense_labels x WHERE x.expense_id = e.id AND x.user_id = e.user_id), '')
		FROM (SELECT * FROM expenses WHERE`+expWhere+`) e
		JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
		JOIN merchants m ON m.id = e.merchant_id AND m.user_id = e.user_id
		LEFT JOIN expenses o ON o.id = e.refunded_expense_id AND o.user_id = e.user_id
		ORDER BY e.id`, expArgs...); err != nil {
		return s, err
	}
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var e snapIncome
		err := rows.Scan(&e.ID, &e.SourceID, &e.SourceCreated, &e.Date, &e.Gross, &e.Taxable, &e.Net, &e.Note,
			&e.Confirmed, &e.ApplyID, &e.ImportID, &e.CreatedAt, &e.UpdatedAt)
		s.Income = append(s.Income, e)
		return err
	}, `SELECT i.id, i.income_source_id, s.created_at, i.received_on, i.gross_cents, i.gross_taxable_cents,
		i.net_cents, i.note, i.confirmed, i.template_apply_id, i.import_id, i.created_at, i.updated_at
		FROM (SELECT * FROM income_entries WHERE`+incWhere+`) i
		JOIN income_sources s ON s.id = i.income_source_id AND s.user_id = i.user_id
		ORDER BY i.id`, incArgs...); err != nil {
		return s, err
	}
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var l snapLink
		err := rows.Scan(&l.RefundID, &l.RefundCreated, &l.ExpenseID)
		s.Links = append(s.Links, l)
		return err
	}, `SELECT id, created_at, refunded_expense_id FROM expenses
		WHERE user_id = ? AND id NOT IN (SELECT id FROM expenses WHERE`+expWhere+`)
		  AND refunded_expense_id IN (SELECT id FROM expenses WHERE`+expWhere+`)`,
		append(append([]any{userID}, expArgs...), expArgs...)...); err != nil {
		return s, err
	}
	return s, nil
}

// snapshotAndDelete stores on the apply every entry dated from..to other than
// the apply's own copies, then deletes them. Nothing is stored when there is
// nothing to delete. from and to are inclusive dates, applyID is the apply and userID its owner. It
// works in tx and returns how many expenses (refunds included) and income entries it deleted.
func snapshotAndDelete(ctx context.Context, tx *sql.Tx, userID, applyID int64, from, to string) (expenses, income int, err error) {
	// The other entries of the month, for both reading and deleting.
	const expWhere = ` user_id = ? AND occurred_on BETWEEN ? AND ? AND template_apply_id IS NOT ?`
	const incWhere = ` user_id = ? AND received_on BETWEEN ? AND ? AND template_apply_id IS NOT ?`
	month := []any{userID, from, to, applyID}

	s, err := takeSnapshot(ctx, tx, userID, expWhere, month, incWhere, month)
	if err != nil || (len(s.Expenses) == 0 && len(s.Income) == 0) {
		return 0, 0, err
	}

	raw, err := json.Marshal(s)
	if err != nil {
		return 0, 0, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE template_applies SET snapshot = ? WHERE id = ? AND user_id = ?`,
		string(raw), applyID, userID); err != nil {
		return 0, 0, err
	}
	if expenses, err = execCount(ctx, tx, `DELETE FROM expenses WHERE`+expWhere, month...); err != nil {
		return 0, 0, err
	}
	income, err = execCount(ctx, tx, `DELETE FROM income_entries WHERE`+incWhere, month...)
	return expenses, income, err
}

// restoreSnapshot puts the snapshot's entries back and returns each one's old
// and restored id. Rows of an import that has since been rolled back stay gone. A deleted category or
// source becomes "Other", a deleted or merged merchant is found or created by
// name, and a row whose id has been taken gets a new one. raw is the applySnapshot as JSON and
// userID the owner. Refund links are put back where both ends still exist. It works in tx; entries
// left out are missing from the returned maps.
func restoreSnapshot(ctx context.Context, tx *sql.Tx, userID int64, raw string) (expenses, income map[int64]int64, err error) {
	var s applySnapshot
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		return nil, nil, err
	}
	// exists reports whether query returns any row.
	exists := func(query string, args ...any) (ok bool, err error) {
		err = tx.QueryRowContext(ctx, `SELECT EXISTS (`+query+`)`, args...).Scan(&ok)
		return ok, err
	}
	// imported reports whether an entry of import id may come back: it has none, or it wasn't
	// rolled back.
	imported := func(id *int64) (bool, error) {
		if id == nil {
			return true, nil
		}
		rolledBack, err := exists(`SELECT 1 FROM imports WHERE id = ? AND user_id = ?
			AND status NOT IN ('running', 'completed')`, *id, userID)
		return !rolledBack, err
	}
	// ref is id if it is still the same row of table, else the user's "Other".
	ref := func(table string, id int64, created string) (int64, error) {
		var out int64
		err := tx.QueryRowContext(ctx, `SELECT id FROM `+table+` WHERE user_id = ? AND (is_protected = 1
			OR (id = ? AND created_at = ?)) ORDER BY is_protected LIMIT 1`, userID, id, created).Scan(&out)
		return out, err
	}
	// free is id if no row of table has it, else nil (SQLite picks one). Ids
	// are shared by all users, so this check alone is not scoped to one.
	free := func(table string, id int64) (any, error) {
		taken, err := exists(`SELECT 1 FROM `+table+` WHERE id = ?`, id)
		if taken {
			return nil, err
		}
		return id, err
	}

	// Two passes, here and for income: rows whose id is free go first, so a
	// new id is never one that a later row needs.
	newID := map[int64]int64{} // old expense id -> restored id
	for _, reassign := range []bool{false, true} {
		for _, e := range s.Expenses {
			if _, done := newID[e.ID]; done {
				continue
			}
			if ok, err := imported(e.ImportID); err != nil {
				return nil, nil, err
			} else if !ok {
				continue
			}
			id, err := free("expenses", e.ID)
			if err != nil {
				return nil, nil, err
			}
			if id == nil && !reassign {
				continue
			}
			cat, err := ref("categories", e.CategoryID, e.CategoryCreated)
			if err != nil {
				return nil, nil, err
			}
			var mer int64
			err = tx.QueryRowContext(ctx, `SELECT id FROM merchants WHERE id = ? AND user_id = ? AND created_at = ?`,
				e.MerchantID, userID, e.MerchantCreated).Scan(&mer)
			if errors.Is(err, sql.ErrNoRows) {
				var m Merchant
				m, err = resolveMerchant(ctx, tx, userID, e.Merchant)
				mer = m.ID
			}
			if err != nil {
				return nil, nil, err
			}
			res, err := tx.ExecContext(ctx, `INSERT INTO expenses (id, user_id, category_id, merchant_id, occurred_on,
				amount_cents, note, confirmed, template_apply_id, import_id, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM template_applies WHERE id = ? AND user_id = ?),
					(SELECT id FROM imports WHERE id = ? AND user_id = ?), ?, ?)`,
				id, userID, cat, mer, e.Date, e.Amount, e.Note, e.Confirmed, e.ApplyID, userID, e.ImportID, userID,
				e.CreatedAt, e.UpdatedAt)
			if err != nil {
				return nil, nil, mapConstraint(err)
			}
			if newID[e.ID], err = res.LastInsertId(); err != nil {
				return nil, nil, err
			}
			if err := setLabels(ctx, tx, userID, newID[e.ID], e.LabelIDs); err != nil {
				return nil, nil, err
			}
		}
	}

	// Refund links, once every expense is back.
	inSnapshot := map[int64]bool{}
	for _, e := range s.Expenses {
		inSnapshot[e.ID] = true
	}
	for _, e := range s.Expenses {
		id, restored := newID[e.ID]
		if !restored || e.RefundedID == nil {
			continue
		}
		target, ok := newID[*e.RefundedID]
		if !inSnapshot[*e.RefundedID] {
			target = *e.RefundedID
			if ok, err = exists(`SELECT 1 FROM expenses WHERE id = ? AND user_id = ? AND created_at = ? AND amount_cents > 0`,
				target, userID, e.RefundedCreated); err != nil {
				return nil, nil, err
			}
		}
		if !ok {
			continue // the original is gone: the refund stays unlinked
		}
		if _, err := tx.ExecContext(ctx, `UPDATE expenses SET refunded_expense_id = ? WHERE id = ? AND user_id = ?`,
			target, id, userID); err != nil {
			return nil, nil, mapConstraint(err)
		}
	}
	for _, l := range s.Links {
		target, ok := newID[l.ExpenseID]
		if !ok {
			continue
		}
		// Not if the refund has since been deleted or linked elsewhere.
		if _, err := tx.ExecContext(ctx, `UPDATE expenses SET refunded_expense_id = ?
			WHERE id = ? AND user_id = ? AND created_at = ? AND amount_cents < 0 AND refunded_expense_id IS NULL`,
			target, l.RefundID, userID, l.RefundCreated); err != nil {
			return nil, nil, mapConstraint(err)
		}
	}

	newInc := map[int64]int64{} // old income id -> restored id
	for _, reassign := range []bool{false, true} {
		for _, e := range s.Income {
			if _, done := newInc[e.ID]; done {
				continue
			}
			if ok, err := imported(e.ImportID); err != nil {
				return nil, nil, err
			} else if !ok {
				continue
			}
			id, err := free("income_entries", e.ID)
			if err != nil {
				return nil, nil, err
			}
			if id == nil && !reassign {
				continue
			}
			src, err := ref("income_sources", e.SourceID, e.SourceCreated)
			if err != nil {
				return nil, nil, err
			}
			res, err := tx.ExecContext(ctx, `INSERT INTO income_entries (id, user_id, income_source_id, received_on,
				gross_cents, gross_taxable_cents, net_cents, note, confirmed, template_apply_id, import_id,
				created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM template_applies WHERE id = ? AND user_id = ?),
					(SELECT id FROM imports WHERE id = ? AND user_id = ?), ?, ?)`,
				id, userID, src, e.Date, e.Gross, e.Taxable, e.Net, e.Note, e.Confirmed, e.ApplyID, userID, e.ImportID, userID,
				e.CreatedAt, e.UpdatedAt)
			if err != nil {
				return nil, nil, mapConstraint(err)
			}
			if newInc[e.ID], err = res.LastInsertId(); err != nil {
				return nil, nil, err
			}
		}
	}
	return newID, newInc, nil
}

// scanAll runs a query and calls scan for each row. args are the query's arguments and tx the
// transaction to read in. An error from scan stops it and is returned.
func scanAll(ctx context.Context, tx *sql.Tx, scan func(*sql.Rows) error, query string, args ...any) error {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}
