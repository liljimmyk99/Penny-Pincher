package store

import (
	"context"
	"database/sql"
	"slices"
	"strconv"
	"strings"
)

// Label is a mark a user puts on expenses.
type Label struct {
	ID           int64
	Name         string
	ExpenseCount int // expenses carrying it, all time
}

// DefaultLabelName is the label every account starts with (seeded by a 0017 trigger).
const DefaultLabelName = "Unnecessary"

// Labels reads and writes the labels table. Every method is scoped to the given user; another
// user's labels behave as if they do not exist.
type Labels struct{ DB *sql.DB }

const labelSelect = `SELECT l.id, l.name,
	(SELECT count(*) FROM expense_labels x WHERE x.label_id = l.id AND x.user_id = l.user_id)
	FROM labels l WHERE l.user_id = ?`

// List returns userID's labels, oldest first.
func (l Labels) List(ctx context.Context, userID int64) ([]Label, error) {
	return listLabels(ctx, l.DB, userID)
}

// listLabels is List read through q, the database or a transaction.
func listLabels(ctx context.Context, q querier, userID int64) ([]Label, error) {
	rows, err := q.QueryContext(ctx, labelSelect+` ORDER BY l.id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Label{}
	for rows.Next() {
		var x Label
		if err := rows.Scan(&x.ID, &x.Name, &x.ExpenseCount); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

// Create adds a label called name for userID and returns it. A bad name is a validation error and
// one already used, ignoring case, is ErrNameTaken.
func (l Labels) Create(ctx context.Context, userID int64, name string) (Label, error) {
	name, err := cleanName(name)
	if err != nil {
		return Label{}, err
	}
	res, err := l.DB.ExecContext(ctx, `INSERT INTO labels (user_id, name) VALUES (?, ?)`, userID, name)
	if err != nil {
		return Label{}, mapConstraint(err)
	}
	id, err := res.LastInsertId()
	return Label{ID: id, Name: name}, err
}

// Rename renames userID's label id and returns it. ErrNotFound means there is no such label; the
// other errors are Create's.
func (l Labels) Rename(ctx context.Context, userID, id int64, name string) (Label, error) {
	name, err := cleanName(name)
	if err != nil {
		return Label{}, err
	}
	if _, err := l.DB.ExecContext(ctx, `UPDATE labels SET name = ?, updated_at = `+nowSQL+`
		WHERE id = ? AND user_id = ?`, name, id, userID); err != nil {
		return Label{}, mapConstraint(err)
	}
	var x Label
	err = l.DB.QueryRowContext(ctx, labelSelect+` AND l.id = ?`, userID, id).Scan(&x.ID, &x.Name, &x.ExpenseCount)
	if err == sql.ErrNoRows {
		return Label{}, ErrNotFound
	}
	return x, err
}

// Delete removes userID's label id from every expense and deletes it. The expenses stay.
// ErrNotFound means there is no such label.
func (l Labels) Delete(ctx context.Context, userID, id int64) error {
	res, err := l.DB.ExecContext(ctx, `DELETE FROM labels WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		if err == nil {
			err = ErrNotFound
		}
		return err
	}
	return nil
}

// setLabels replaces the labels of userID's expense in tx. Ids that are not one of the user's
// labels, such as one deleted since an undo record was written, are dropped.
func setLabels(ctx context.Context, tx *sql.Tx, userID, expenseID int64, ids []int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM expense_labels WHERE expense_id = ? AND user_id = ?`,
		expenseID, userID); err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO expense_labels (expense_id, label_id, user_id)
			SELECT ?, id, user_id FROM labels WHERE id = ? AND user_id = ?`, expenseID, id, userID); err != nil {
			return err
		}
	}
	return nil
}

// checkLabels returns a validation error on field unless every id is one of userID's labels.
func checkLabels(ctx context.Context, q querier, userID int64, ids []int64, field string) error {
	for _, id := range ids {
		var ok bool
		if err := q.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM labels WHERE id = ? AND user_id = ?)`,
			id, userID).Scan(&ok); err != nil {
			return err
		}
		if !ok {
			return invalid(field, "must be your labels")
		}
	}
	return nil
}

// parseIDs splits a group_concat of ids into a sorted list, empty for "".
func parseIDs(s string) []int64 {
	out := []int64{}
	for _, p := range strings.Split(s, ",") {
		if id, err := strconv.ParseInt(p, 10, 64); err == nil {
			out = append(out, id)
		}
	}
	slices.Sort(out)
	return out
}

// LabelCategory is a label's spending in one category.
type LabelCategory struct {
	CategoryID   int64
	TotalCents   int64
	ExpenseCount int // refunds excluded
}

// LabelMonth is a label's spending in one month.
type LabelMonth struct {
	LabelID            int64
	Name               string
	TotalCents         int64
	ExpenseCount       int
	PreviousTotalCents int64
	Categories         []LabelCategory // largest first
}

// LabelYear is a label's spending in one year.
type LabelYear struct {
	LabelID      int64
	Name         string
	TotalCents   int64
	ExpenseCount int
	MonthCents   [12]int64
	Categories   []LabelCategory // largest first
}

type labelRow struct {
	label, category int64
	month           string // YYYY-MM
	cents           int64
	count           int
}

// labelRows totals userID's labelled entries dated from..to by label, category and month.
func labelRows(ctx context.Context, q querier, userID int64, from, to string) ([]labelRow, error) {
	rows, err := q.QueryContext(ctx, `SELECT label_id, category_id, substr(occurred_on, 1, 7),
		SUM(amount_cents), SUM(amount_cents > 0)
		FROM labelled_expenses WHERE user_id = ? AND occurred_on BETWEEN ? AND ?
		GROUP BY 1, 2, 3`, userID, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []labelRow
	for rows.Next() {
		var r labelRow
		if err := rows.Scan(&r.label, &r.category, &r.month, &r.cents, &r.count); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// addCategory adds r to its category in cs, creating it if new.
func addCategory(cs []LabelCategory, r labelRow) []LabelCategory {
	i := slices.IndexFunc(cs, func(c LabelCategory) bool { return c.CategoryID == r.category })
	if i < 0 {
		i, cs = len(cs), append(cs, LabelCategory{CategoryID: r.category})
	}
	cs[i].TotalCents += r.cents
	cs[i].ExpenseCount += r.count
	return cs
}

// sortCategories orders cs by total, largest first.
func sortCategories(cs []LabelCategory) {
	slices.SortFunc(cs, func(a, b LabelCategory) int {
		if a.TotalCents != b.TotalCents {
			if a.TotalCents > b.TotalCents {
				return -1
			}
			return 1
		}
		return int(a.CategoryID - b.CategoryID)
	})
}
