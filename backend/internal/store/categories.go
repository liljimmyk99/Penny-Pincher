package store

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// Category is an expense category row.
type Category struct {
	ID          int64
	Name        string
	Color       *string // "#RRGGBB", or nil for none
	IsSaving    bool
	IsProtected bool // true only for "Other"
	SortOrder   int
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

// NewCategory is the input for Categories.Create.
type NewCategory struct {
	Name     string
	Color    *string
	IsSaving bool
}

// CategoryPatch is a partial update. Nil fields are left unchanged; Color is
// applied only when SetColor is true (a nil Color then clears it).
type CategoryPatch struct {
	Name     *string
	SetColor bool
	Color    *string
	IsSaving *bool
}

// Categories reads and writes the categories table. Every method is scoped to
// the given user; another user's categories behave as if they do not exist.
type Categories struct {
	DB  *sql.DB
	Now func() time.Time // defaults to time.Now
}

// now returns the current time from c.Now, or the real clock when that is nil.
func (c Categories) now() time.Time {
	if c.Now != nil {
		return c.Now()
	}
	return time.Now()
}

const undoCategoryDelete = "category_delete"

// deletedCategory is the undo payload of Delete. *Created fields are the
// created_at of the row an id pointed at: SQLite reuses ids, so the id alone
// does not identify a row.
type deletedCategory struct {
	Name      string         `json:"name"`
	Color     *string        `json:"color"`
	IsSaving  bool           `json:"is_saving"`
	SortOrder int            `json:"sort_order"`
	CreatedAt string         `json:"created_at"`
	Expenses  []deletedMove  `json:"expenses,omitempty"`
	Items     []deletedMove  `json:"items,omitempty"`
	Trends    []deletedTrend `json:"trends,omitempty"`
}

// deletedMove is an expense or template item that was moved to "Other". Items
// have no created_at of their own, so they carry their template and merchant.
type deletedMove struct {
	ID         int64  `json:"id"`
	CreatedAt  string `json:"created_at"` // of the expense, or of the item's template
	TemplateID int64  `json:"template_id,omitempty"`
	MerchantID int64  `json:"merchant_id,omitempty"`
}

// deletedTrend is a saved trend that matched or was narrowed by the category.
// Records written before #403 have only category trends: an empty MatchType
// means category and an empty Range the default.
type deletedTrend struct {
	Name            string  `json:"name"`
	MatchType       string  `json:"match_type,omitempty"`
	MerchantID      *int64  `json:"merchant_id,omitempty"`
	MatchText       *string `json:"match_text,omitempty"`
	SplitByCategory bool    `json:"split_by_category,omitempty"`
	Range           string  `json:"range,omitempty"`
	SinceDate       *string `json:"since_date,omitempty"`
	Measure         string  `json:"measure"`
	SortOrder       int     `json:"sort_order"`
	CreatedAt       string  `json:"created_at"`
	UpdatedAt       string  `json:"updated_at"`
}

const categoryCols = `id, name, color, is_saving, is_protected, sort_order, created_at, updated_at`

// sortStep spaces sort_order values so the seeded order and reorders agree.
const sortStep = 10

var colorRE = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

type querier interface {
	// QueryContext runs query with args and returns its rows; see database/sql.
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	// QueryRowContext runs query with args and returns at most one row; see database/sql.
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// List returns every category for the user, in sort order. userID's list is never empty, since
// "Other" always exists.
func (c Categories) List(ctx context.Context, userID int64) ([]Category, error) {
	return listCategories(ctx, c.DB, userID)
}

// Create adds a category at the end of the list, or just before "Other" when
// "Other" is last. in is the new category for userID, and the stored row is returned. A bad name or
// color is a validation error; a name userID already uses, ignoring case, is ErrNameTaken.
func (c Categories) Create(ctx context.Context, userID int64, in NewCategory) (Category, error) {
	name, err := cleanName(in.Name)
	if err != nil {
		return Category{}, err
	}
	if err := checkColor(in.Color); err != nil {
		return Category{}, err
	}

	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return Category{}, err
	}
	defer tx.Rollback()

	if err := checkNameFree(ctx, tx, "categories", userID, name, 0); err != nil {
		return Category{}, err
	}
	sort, err := nextSortOrder(ctx, tx, "categories", userID)
	if err != nil {
		return Category{}, err
	}

	res, err := tx.ExecContext(ctx,
		`INSERT INTO categories (user_id, name, color, is_saving, sort_order) VALUES (?, ?, ?, ?, ?)`,
		userID, name, in.Color, in.IsSaving, sort)
	if err != nil {
		return Category{}, mapConstraint(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Category{}, err
	}
	cat, err := getCategory(ctx, tx, userID, id)
	if err != nil {
		return Category{}, err
	}
	return cat, tx.Commit()
}

// Update applies a partial update. On the protected "Other" category only the
// colour may change; anything else returns ErrProtected. p holds the changes and the updated row is
// returned. ErrNotFound means userID has no category id, and ErrNameTaken that another category has
// the name. An empty patch or a bad value is a validation error.
func (c Categories) Update(ctx context.Context, userID, id int64, p CategoryPatch) (Category, error) {
	if p.Name == nil && !p.SetColor && p.IsSaving == nil {
		return Category{}, invalid("body", "must set at least one of name, color, is_saving")
	}
	var name string
	if p.Name != nil {
		var err error
		if name, err = cleanName(*p.Name); err != nil {
			return Category{}, err
		}
	}
	if p.SetColor {
		if err := checkColor(p.Color); err != nil {
			return Category{}, err
		}
	}

	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return Category{}, err
	}
	defer tx.Rollback()

	cur, err := getCategory(ctx, tx, userID, id)
	if err != nil {
		return Category{}, err
	}
	if cur.IsProtected && (p.Name != nil || p.IsSaving != nil) {
		return Category{}, ErrProtected
	}

	sets := []string{"updated_at = " + nowSQL}
	var args []any
	if p.Name != nil {
		if err := checkNameFree(ctx, tx, "categories", userID, name, id); err != nil {
			return Category{}, err
		}
		sets = append(sets, "name = ?")
		args = append(args, name)
	}
	if p.SetColor {
		sets = append(sets, "color = ?")
		args = append(args, p.Color)
	}
	if p.IsSaving != nil {
		sets = append(sets, "is_saving = ?")
		args = append(args, *p.IsSaving)
	}
	args = append(args, id, userID)
	if _, err := tx.ExecContext(ctx,
		`UPDATE categories SET `+strings.Join(sets, ", ")+` WHERE id = ? AND user_id = ?`, args...); err != nil {
		return Category{}, mapConstraint(err)
	}
	cat, err := getCategory(ctx, tx, userID, id)
	if err != nil {
		return Category{}, err
	}
	return cat, tx.Commit()
}

// Reorder sets sort_order for the whole list. ids must name every one of the
// user's categories exactly once ("Other" included). Otherwise it returns a validation error and
// changes nothing. It returns userID's list in the new order.
func (c Categories) Reorder(ctx context.Context, userID int64, ids []int64) ([]Category, error) {
	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	current, err := listCategories(ctx, tx, userID)
	if err != nil {
		return nil, err
	}
	have := make([]int64, len(current))
	for i, cat := range current {
		have[i] = cat.ID
	}
	if err := applyOrder(ctx, tx, "categories", userID, have, ids, "category"); err != nil {
		return nil, err
	}
	out, err := listCategories(ctx, tx, userID)
	if err != nil {
		return nil, err
	}
	return out, tx.Commit()
}

// Delete removes a category in one transaction: its expenses and template
// items move to "Other", saved trends matching or narrowed by it are removed, then the row
// is deleted. What changed is recorded so Restore can undo it for UndoWindow.
// Deleting "Other" returns ErrProtected. ErrNotFound means userID has no category id.
func (c Categories) Delete(ctx context.Context, userID, id int64) error {
	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	cur, err := getCategory(ctx, tx, userID, id)
	if err != nil {
		return err
	}
	if cur.IsProtected {
		return ErrProtected
	}
	var otherID int64
	if err := tx.QueryRowContext(ctx,
		`SELECT id FROM categories WHERE user_id = ? AND is_protected = 1`, userID).Scan(&otherID); err != nil {
		return err
	}

	rec := deletedCategory{Name: cur.Name, Color: cur.Color, IsSaving: cur.IsSaving, SortOrder: cur.SortOrder}
	if err := tx.QueryRowContext(ctx,
		`SELECT created_at FROM categories WHERE id = ? AND user_id = ?`, id, userID).Scan(&rec.CreatedAt); err != nil {
		return err
	}
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var m deletedMove
		err := rows.Scan(&m.ID, &m.CreatedAt)
		rec.Expenses = append(rec.Expenses, m)
		return err
	}, `SELECT id, created_at FROM expenses WHERE user_id = ? AND category_id = ?`, userID, id); err != nil {
		return err
	}
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var m deletedMove
		err := rows.Scan(&m.ID, &m.CreatedAt, &m.TemplateID, &m.MerchantID)
		rec.Items = append(rec.Items, m)
		return err
	}, `SELECT i.id, t.created_at, i.template_id, i.merchant_id FROM template_expense_items i
		JOIN templates t ON t.id = i.template_id AND t.user_id = i.user_id
		WHERE i.user_id = ? AND i.category_id = ?`, userID, id); err != nil {
		return err
	}
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var t deletedTrend
		err := rows.Scan(&t.Name, &t.MatchType, &t.MerchantID, &t.MatchText, &t.SplitByCategory, &t.Range,
			&t.SinceDate, &t.Measure, &t.SortOrder, &t.CreatedAt, &t.UpdatedAt)
		rec.Trends = append(rec.Trends, t)
		return err
	}, `SELECT name, match_type, merchant_id, match_text, split_by_category, range_kind, since_date,
		       measure, sort_order, created_at, updated_at FROM saved_trends
		WHERE user_id = ? AND category_id = ?`, userID, id); err != nil {
		return err
	}
	if err := saveUndo(ctx, tx, userID, undoCategoryDelete, id, rec, c.now()); err != nil {
		return err
	}

	// The categories_reassign_to_other trigger would do the moves too; doing
	// them here keeps the rule visible and the trigger a safety net.
	for _, q := range []string{
		`UPDATE expenses SET category_id = ?, updated_at = ` + nowSQL + ` WHERE user_id = ? AND category_id = ?`,
		`UPDATE template_expense_items SET category_id = ? WHERE user_id = ? AND category_id = ?`,
	} {
		if _, err := tx.ExecContext(ctx, q, otherID, userID, id); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM saved_trends WHERE user_id = ? AND category_id = ?`,
		userID, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM categories WHERE id = ? AND user_id = ?`, id, userID); err != nil {
		return mapConstraint(err)
	}
	return tx.Commit()
}

// Restore undoes Delete within UndoWindow, in one transaction: the category
// comes back (with its old id unless that has been reused), expenses and
// template items still in "Other" move back, and its saved trends (matched or
// narrowed by it) return unless their name has been taken or their merchant
// has been deleted. Nothing is removed. ErrNotFound if there is
// nothing to restore, ErrRestoreExpired after the window, ErrNameTaken if
// another category has the name. id is the deleted category's id and userID its owner. The restored
// row is returned; use its id, which may differ.
func (c Categories) Restore(ctx context.Context, userID, id int64) (Category, error) {
	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return Category{}, err
	}
	defer tx.Rollback()

	var rec deletedCategory
	recID, err := loadUndo(ctx, tx, userID, undoCategoryDelete, id, &rec, c.now())
	if err != nil {
		return Category{}, err
	}
	if err := checkNameFree(ctx, tx, "categories", userID, rec.Name, 0); err != nil {
		return Category{}, err
	}
	// NULL lets SQLite pick an id. Ids are shared by all users.
	res, err := tx.ExecContext(ctx, `INSERT INTO categories
		(id, user_id, name, color, is_saving, sort_order, created_at, updated_at)
		VALUES ((SELECT ? WHERE NOT EXISTS (SELECT 1 FROM categories WHERE id = ?)), ?, ?, ?, ?, ?, ?, `+nowSQL+`)`,
		id, id, userID, rec.Name, rec.Color, rec.IsSaving, rec.SortOrder, rec.CreatedAt)
	if err != nil {
		return Category{}, mapConstraint(err)
	}
	newID, err := res.LastInsertId()
	if err != nil {
		return Category{}, err
	}

	const other = `(SELECT id FROM categories WHERE user_id = ? AND is_protected = 1)`
	for _, m := range rec.Expenses {
		if _, err := tx.ExecContext(ctx, `UPDATE expenses SET category_id = ?, updated_at = `+nowSQL+`
			WHERE id = ? AND created_at = ? AND user_id = ? AND category_id = `+other,
			newID, m.ID, m.CreatedAt, userID, userID); err != nil {
			return Category{}, err
		}
	}
	for _, m := range rec.Items {
		if _, err := tx.ExecContext(ctx, `UPDATE template_expense_items SET category_id = ?
			WHERE id = ? AND template_id = ? AND merchant_id = ? AND user_id = ? AND category_id = `+other+`
			AND EXISTS (SELECT 1 FROM templates WHERE id = ? AND user_id = ? AND created_at = ?)`,
			newID, m.ID, m.TemplateID, m.MerchantID, userID, userID, m.TemplateID, userID, m.CreatedAt); err != nil {
			return Category{}, err
		}
	}
	for _, t := range rec.Trends {
		if t.MatchType == "" {
			t.MatchType = MatchCategory
		}
		if t.Range == "" {
			t.Range = DefaultRange
		}
		// A merchant trend whose merchant has been deleted since is skipped.
		if _, err := tx.ExecContext(ctx, `INSERT INTO saved_trends
			(user_id, name, match_type, merchant_id, category_id, match_text, split_by_category, range_kind,
			 since_date, measure, sort_order, created_at, updated_at)
			SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
			 WHERE ? IS NULL OR EXISTS (SELECT 1 FROM merchants WHERE id = ? AND user_id = ?)
			ON CONFLICT (user_id, name) DO NOTHING`,
			userID, t.Name, t.MatchType, t.MerchantID, newID, t.MatchText, t.SplitByCategory, t.Range,
			t.SinceDate, t.Measure, t.SortOrder, t.CreatedAt, t.UpdatedAt,
			t.MerchantID, t.MerchantID, userID); err != nil {
			return Category{}, mapConstraint(err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM undo_records WHERE id = ? AND user_id = ?`, recID, userID); err != nil {
		return Category{}, err
	}
	cat, err := getCategory(ctx, tx, userID, newID)
	if err != nil {
		return Category{}, err
	}
	return cat, tx.Commit()
}

const nowSQL = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`

// listCategories returns userID's categories in sort order, read through q, the database or a
// transaction.
func listCategories(ctx context.Context, q querier, userID int64) ([]Category, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+categoryCols+` FROM categories WHERE user_id = ? ORDER BY sort_order, id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Category{}
	for rows.Next() {
		cat, err := scanCategory(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, cat)
	}
	return out, rows.Err()
}

// getCategory returns userID's category id, read through q. Another user's category is ErrNotFound.
func getCategory(ctx context.Context, q querier, userID, id int64) (Category, error) {
	cat, err := scanCategory(q.QueryRowContext(ctx,
		`SELECT `+categoryCols+` FROM categories WHERE id = ? AND user_id = ?`, id, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return Category{}, ErrNotFound
	}
	return cat, err
}

// scanCategory reads the current row of s, a *sql.Row or *sql.Rows whose Scan reads categoryCols.
func scanCategory(s interface{ Scan(...any) error }) (Category, error) {
	var (
		cat              Category
		color            sql.NullString
		created, updated string
	)
	if err := s.Scan(&cat.ID, &cat.Name, &color, &cat.IsSaving, &cat.IsProtected, &cat.SortOrder, &created, &updated); err != nil {
		return Category{}, err
	}
	if color.Valid {
		cat.Color = &color.String
	}
	var err error
	if cat.CreatedAt, err = parseTS(created); err != nil {
		return Category{}, err
	}
	if cat.UpdatedAt, err = parseTS(updated); err != nil {
		return Category{}, err
	}
	return cat, nil
}

// cleanName trims a name and checks the spec's 1–100 character limit. It returns s trimmed, or a
// validation error on "name".
func cleanName(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", invalid("name", "must not be empty")
	}
	if utf8.RuneCountInString(s) > 100 {
		return "", invalid("name", "must be at most 100 characters")
	}
	return s, nil
}

// checkColor returns a validation error when c is neither nil nor "#RRGGBB".
func checkColor(c *string) error {
	if c != nil && !colorRE.MatchString(*c) {
		return invalid("color", "must look like #RRGGBB")
	}
	return nil
}

// parseTS parses a stored timestamp s, such as created_at.
func parseTS(s string) (time.Time, error) { return time.Parse(time.RFC3339Nano, s) }
