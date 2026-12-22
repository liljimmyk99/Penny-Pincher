package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// Review history limits per import (AGENTS.md §6.14). When either is passed the
// oldest steps are dropped and History.Trimmed turns on.
const (
	MaxEditSteps     = 100
	MaxEditSnapshots = 200000
	// MaxTargetRows is the longest explicit list of rows an action may name.
	MaxTargetRows = 1000
)

// Review actions, matching the spec's ImportEditAction.
const (
	EditActionEdit    = "edit"
	EditActionSkip    = "skip"
	EditActionRestore = "restore"
	EditActionRevert  = "revert"
)

// Row statuses for filters, matching the spec's ImportRowStatus.
const (
	RowStatusReady   = "ready"
	RowStatusProblem = "problem"
	RowStatusSkipped = "skipped"
)

// ReviewFilter selects rows of one import. Zero values mean no filter.
type ReviewFilter struct {
	Sheet  string
	Year   int
	Month  int // 1-12
	Status string
	Q      string
}

// ReviewRow is a checked row with its issues and its duplicate warning.
type ReviewRow struct {
	ImportRow
	Issues            []ImportIssue
	PossibleDuplicate bool
}

// RowRef names one row of an import.
type RowRef struct {
	Sheet     string
	RowNumber int
}

// RowTarget is the rows an action applies to: an explicit list or a filter.
type RowTarget struct {
	Rows   []RowRef
	Filter *ReviewFilter
}

// DateChange sets a date: Exact (YYYY-MM-DD) or Day, a day of month that keeps
// each row's own month and clamps to the last day of a shorter month.
type DateChange struct {
	Exact string
	Day   int
}

// RowChanges are the fields an edit sets; nil fields are left alone. Note ""
// clears the note.
type RowChanges struct {
	Date     *DateChange
	Category *string
	Source   *string
	Merchant *string
	Note     *string
	Amount   *int64
	Gross    *int64
	Taxable  *int64
	Net      *int64
}

// fields lists the names of the fields set, in a fixed order.
func (c RowChanges) fields() []string {
	var f []string
	// add appends name to the list when set is true.
	add := func(set bool, name string) {
		if set {
			f = append(f, name)
		}
	}
	add(c.Date != nil, "date")
	add(c.Category != nil, "category")
	add(c.Source != nil, "source")
	add(c.Merchant != nil, "merchant")
	add(c.Amount != nil, "amount_cents")
	add(c.Gross != nil, "gross_cents")
	add(c.Taxable != nil, "gross_taxable_cents")
	add(c.Net != nil, "net_cents")
	add(c.Note != nil, "note")
	return f
}

// Revalidate checks a row's current cells again (imports.Revalidator.Check).
// The store cannot import that package, so the caller passes it in.
type Revalidate func(sheet string, cells []string) (ImportRow, []ImportIssue)

// EditStep is one step of the history.
type EditStep struct {
	ID          int64 // seq, increasing within the import
	Action      string
	Fields      []string
	RowsChanged int
	CreatedAt   time.Time
	Undone      bool
}

// EditHistory is the steps (newest first) and what is possible next.
type EditHistory struct {
	Items   []EditStep
	CanUndo bool
	CanRedo bool
	Trimmed bool
}

// EditResult is what an action did.
type EditResult struct {
	Matched           int
	Changed           int
	Unchanged         int
	StillWithProblems int // of the changed rows
	History           EditHistory
	Import            Import
}

var (
	// ErrNothingToUndo / ErrNothingToRedo: the history has no such step.
	ErrNothingToUndo = errors.New("nothing to undo")
	ErrNothingToRedo = errors.New("nothing to redo")
)

// rowState is a row with its issues: everything an action can change.
type rowState struct {
	ImportRow
	Issues []ImportIssue
}

const rowCols = `r.sheet, r.row_number, r.ready, r.occurred_on, r.category, r.merchant, r.source,
	r.amount_cents, r.gross_cents, r.gross_taxable_cents, r.net_cents, r.note, r.original, r.cells,
	r.skipped, r.edited`

// scanRow reads the current row of s, a *sql.Row or *sql.Rows whose Scan reads rowCols. extra are
// the destinations for any columns selected after those.
func scanRow(s interface{ Scan(...any) error }, extra ...any) (ImportRow, error) {
	var (
		r                         ImportRow
		date, cat, mer, src, note sql.NullString
		orig, cells               sql.NullString
		amount, gross, tax, net   sql.NullInt64
	)
	dest := append([]any{&r.Sheet, &r.RowNumber, &r.Ready, &date, &cat, &mer, &src, &amount, &gross,
		&tax, &net, &note, &orig, &cells, &r.Skipped, &r.Edited}, extra...)
	if err := s.Scan(dest...); err != nil {
		return ImportRow{}, err
	}
	r.Date, r.Category, r.Merchant, r.Source = strPtr(date), strPtr(cat), strPtr(mer), strPtr(src)
	r.Amount, r.Gross, r.Taxable, r.Net = intPtr(amount), intPtr(gross), intPtr(tax), intPtr(net)
	r.Note, r.Original, r.Cells = strPtr(note), strPtr(orig), strPtr(cells)
	return r, nil
}

// validate checks a filter's values. Q may be at most 200 characters.
func (f ReviewFilter) validate() error {
	switch f.Sheet {
	case "", SheetExpenses, SheetIncome:
	default:
		return invalid("sheet", "is not a known sheet")
	}
	switch f.Status {
	case "", RowStatusReady, RowStatusProblem, RowStatusSkipped:
	default:
		return invalid("status", "is not a known row status")
	}
	if f.Year != 0 && (f.Year < 1900 || f.Year > 9999) {
		return invalid("year", "is out of range")
	}
	if f.Month != 0 && (f.Month < 1 || f.Month > 12) {
		return invalid("month", "must be 1 to 12")
	}
	if len([]rune(f.Q)) > 200 {
		return invalid("q", "is too long")
	}
	return nil
}

// where builds the SQL condition (on import_rows aliased r) for the filter. It starts with " AND ",
// or is empty without a filter, and comes with its arguments. A row whose date couldn't be read
// never matches a year or month.
func (f ReviewFilter) where() (string, []any) {
	var conds []string
	var args []any
	if f.Sheet != "" {
		conds, args = append(conds, `r.sheet = ?`), append(args, f.Sheet)
	}
	if f.Year != 0 {
		conds, args = append(conds, `substr(r.occurred_on, 1, 4) = ?`), append(args, fmt.Sprintf("%04d", f.Year))
	}
	if f.Month != 0 {
		conds, args = append(conds, `substr(r.occurred_on, 6, 2) = ?`), append(args, fmt.Sprintf("%02d", f.Month))
	}
	switch f.Status {
	case RowStatusReady:
		conds = append(conds, `r.ready = 1 AND r.skipped = 0`)
	case RowStatusProblem:
		conds = append(conds, `r.ready = 0 AND r.skipped = 0`)
	case RowStatusSkipped:
		conds = append(conds, `r.skipped = 1`)
	}
	if q := strings.TrimSpace(f.Q); q != "" {
		like := "%" + escapeLike(q) + "%"
		conds = append(conds, `(r.merchant LIKE ? ESCAPE '\' OR r.category LIKE ? ESCAPE '\'
			OR r.source LIKE ? ESCAPE '\' OR r.note LIKE ? ESCAPE '\')`)
		args = append(args, like, like, like, like)
	}
	if len(conds) == 0 {
		return ``, nil
	}
	return ` AND ` + strings.Join(conds, ` AND `), args
}

// reviewImport returns the import, or ErrNotFound / ErrImportWrongStatus when
// it is not in review. id is the import and userID its owner. q is the database or a transaction.
func reviewImport(ctx context.Context, q querier, userID, id int64) (Import, error) {
	imp, err := getImport(ctx, q, userID, id)
	if err != nil {
		return Import{}, err
	}
	if imp.Status != ImportReview {
		return Import{}, ErrImportWrongStatus
	}
	return imp, nil
}

// duplicateSQL is true for a row that looks like another row of the same
// import (not skipped) or an entry already in the app: same date, amount and
// merchant (expenses) or same date, source, gross and net (income).
const duplicateSQL = `(
  r.occurred_on IS NOT NULL AND (
    (r.sheet = 'expenses' AND r.amount_cents IS NOT NULL AND r.merchant IS NOT NULL AND (
       EXISTS (SELECT 1 FROM import_rows o WHERE o.import_id = r.import_id AND o.sheet = r.sheet
               AND o.row_number <> r.row_number AND o.skipped = 0 AND o.occurred_on = r.occurred_on
               AND o.amount_cents = r.amount_cents AND o.merchant = r.merchant COLLATE NOCASE)
       OR EXISTS (SELECT 1 FROM expenses e JOIN merchants m ON m.id = e.merchant_id
               WHERE e.user_id = r.user_id AND e.occurred_on = r.occurred_on
               AND e.amount_cents = r.amount_cents AND m.name = r.merchant COLLATE NOCASE)))
    OR
    (r.sheet = 'income' AND r.gross_cents IS NOT NULL AND r.net_cents IS NOT NULL AND r.source IS NOT NULL AND (
       EXISTS (SELECT 1 FROM import_rows o WHERE o.import_id = r.import_id AND o.sheet = r.sheet
               AND o.row_number <> r.row_number AND o.skipped = 0 AND o.occurred_on = r.occurred_on
               AND o.gross_cents = r.gross_cents AND o.net_cents = r.net_cents
               AND o.source = r.source COLLATE NOCASE)
       OR EXISTS (SELECT 1 FROM income_entries n JOIN income_sources s ON s.id = n.income_source_id
               WHERE n.user_id = r.user_id AND n.received_on = r.occurred_on
               AND n.gross_cents = r.gross_cents AND n.net_cents = r.net_cents
               AND s.name = r.source COLLATE NOCASE)))
  ))`

// ListRows returns one page of the import's rows in file order, with issues
// and duplicate warnings. page is 1-based. The import must be in review. pageSize is 1 to 200, f
// narrows the rows, and id is an import of userID's, else ErrNotFound. The second result is the
// number of rows that match f on all pages. Any other status is ErrImportWrongStatus.
func (x Imports) ListRows(ctx context.Context, userID, id int64, f ReviewFilter, page, pageSize int) ([]ReviewRow, int, error) {
	if err := f.validate(); err != nil {
		return nil, 0, err
	}
	if page < 1 || pageSize < 1 || pageSize > 200 {
		return nil, 0, invalid("page", "or page_size is out of range")
	}
	if _, err := reviewImport(ctx, x.DB, userID, id); err != nil {
		return nil, 0, err
	}
	cond, args := f.where()
	base := []any{id, userID}

	var total int
	if err := x.DB.QueryRowContext(ctx,
		`SELECT count(*) FROM import_rows r WHERE r.import_id = ? AND r.user_id = ?`+cond,
		append(append([]any{}, base...), args...)...).Scan(&total); err != nil {
		return nil, 0, err
	}

	q := `SELECT ` + rowCols + `, ` + duplicateSQL + ` FROM import_rows r
		WHERE r.import_id = ? AND r.user_id = ?` + cond + ` ORDER BY r.sheet, r.row_number LIMIT ? OFFSET ?`
	qargs := append(append(append([]any{}, base...), args...), pageSize, (page-1)*pageSize)
	rows, err := x.DB.QueryContext(ctx, q, qargs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []ReviewRow{}
	for rows.Next() {
		var dup bool
		r, err := scanRow(rows, &dup)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, ReviewRow{ImportRow: r, Issues: []ImportIssue{}, PossibleDuplicate: dup})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	rows.Close()

	refs := make([]RowRef, len(out))
	for i, r := range out {
		refs[i] = RowRef{r.Sheet, r.RowNumber}
	}
	issues, err := loadIssues(ctx, x.DB, id, userID, refs)
	if err != nil {
		return nil, 0, err
	}
	for i := range out {
		if is := issues[RowRef{out[i].Sheet, out[i].RowNumber}]; is != nil {
			out[i].Issues = is
		}
	}
	return out, total, nil
}

// loadIssues returns the issues of the named rows, in column-insert order. id is the import, userID
// its owner and refs the rows. A row without issues isn't in the map. q is the database or a
// transaction.
func loadIssues(ctx context.Context, q querier, id, userID int64, refs []RowRef) (map[RowRef][]ImportIssue, error) {
	out := map[RowRef][]ImportIssue{}
	if len(refs) == 0 {
		return out, nil
	}
	want := make(map[RowRef]bool, len(refs))
	lo, hi := map[string]int{}, map[string]int{}
	for _, r := range refs {
		want[r] = true
		if l, ok := lo[r.Sheet]; !ok || r.RowNumber < l {
			lo[r.Sheet] = r.RowNumber
		}
		if r.RowNumber > hi[r.Sheet] {
			hi[r.Sheet] = r.RowNumber
		}
	}
	for sheet := range lo {
		rows, err := q.QueryContext(ctx, `SELECT sheet, row_number, column_name, code, value, message
			FROM import_issues WHERE import_id = ? AND user_id = ? AND sheet = ?
			AND row_number BETWEEN ? AND ? ORDER BY row_number, id`, id, userID, sheet, lo[sheet], hi[sheet])
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var is ImportIssue
			if err := rows.Scan(&is.Sheet, &is.RowNumber, &is.Column, &is.Code, &is.Value, &is.Message); err != nil {
				rows.Close()
				return nil, err
			}
			if k := (RowRef{is.Sheet, is.RowNumber}); want[k] {
				out[k] = append(out[k], is)
			}
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
	}
	return out, nil
}

// MerchantNames returns the user's stored merchant names, for suggesting
// stored merchants in place of typed ones. They are sorted by name, and userID is whose to read.
func (x Imports) MerchantNames(ctx context.Context, userID int64) ([]string, error) {
	rows, err := x.DB.QueryContext(ctx, `SELECT name FROM merchants WHERE user_id = ? ORDER BY name COLLATE NOCASE`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var n string
		if err := rows.Scan(&n); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

// selectTarget returns the target's rows, with their issues, locked to this
// transaction. needSheet makes a single sheet mandatory (an edit). id is the import, userID its
// owner and tx the transaction to read in. A repeated row counts once. A bad target, or a row that
// isn't in the import, is a validation error; a filter that matches nothing is not.
func selectTarget(ctx context.Context, tx *sql.Tx, userID, id int64, t RowTarget, needSheet bool) ([]rowState, error) {
	if (len(t.Rows) == 0) == (t.Filter == nil) {
		return nil, invalid("target", "must name rows or a filter, not both or neither")
	}
	var out []rowState
	if t.Filter != nil {
		f := *t.Filter
		if err := f.validate(); err != nil {
			return nil, err
		}
		if needSheet && f.Sheet == "" {
			return nil, invalid("target.filter.sheet", "is required to edit by filter")
		}
		cond, args := f.where()
		rows, err := tx.QueryContext(ctx, `SELECT `+rowCols+` FROM import_rows r
			WHERE r.import_id = ? AND r.user_id = ?`+cond+` ORDER BY r.sheet, r.row_number`,
			append([]any{id, userID}, args...)...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			r, err := scanRow(rows)
			if err != nil {
				rows.Close()
				return nil, err
			}
			out = append(out, rowState{ImportRow: r})
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return nil, err
		}
	} else {
		if len(t.Rows) > MaxTargetRows {
			return nil, invalid("target.rows", "has more than 1000 rows")
		}
		seen := map[RowRef]bool{}
		for i, ref := range t.Rows {
			if ref.Sheet != SheetExpenses && ref.Sheet != SheetIncome {
				return nil, invalid(fmt.Sprintf("target.rows[%d].sheet", i), "is not a known sheet")
			}
			if needSheet && ref.Sheet != t.Rows[0].Sheet {
				return nil, invalid("target.rows", "must all be on one sheet")
			}
			if seen[ref] {
				continue
			}
			seen[ref] = true
			r, err := scanRow(tx.QueryRowContext(ctx, `SELECT `+rowCols+` FROM import_rows r
				WHERE r.import_id = ? AND r.user_id = ? AND r.sheet = ? AND r.row_number = ?`,
				id, userID, ref.Sheet, ref.RowNumber))
			if errors.Is(err, sql.ErrNoRows) {
				return nil, invalid(fmt.Sprintf("target.rows[%d]", i), "is not a row of this import")
			}
			if err != nil {
				return nil, err
			}
			out = append(out, rowState{ImportRow: r})
		}
	}
	refs := make([]RowRef, len(out))
	for i, r := range out {
		refs[i] = RowRef{r.Sheet, r.RowNumber}
	}
	issues, err := loadIssues(ctx, tx, id, userID, refs)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Issues = issues[RowRef{out[i].Sheet, out[i].RowNumber}]
	}
	return out, nil
}

// mutator turns a row into its new state. Returning cur as it was means the
// action does not apply to that row; an error stops the whole action.
type mutator func(cur rowState) (rowState, error)

// EditRows sets the fields in changes on the target rows (one sheet), checking
// each row again with reval. Only the fields set change. One transaction, one
// history step. ch is those changes and t the target in userID's import id. A day of month leaves a
// row without a readable date untouched, other fields included. A bad change, or a category or
// source that doesn't exist, is a validation error and nothing is changed. ErrNotFound and
// ErrImportWrongStatus are as for ListRows.
func (x Imports) EditRows(ctx context.Context, userID, id int64, t RowTarget, ch RowChanges, reval Revalidate) (EditResult, error) {
	fields := ch.fields()
	if len(fields) == 0 {
		return EditResult{}, invalid("changes", "must set at least one field")
	}
	if ch.Date != nil {
		d := ch.Date
		if (d.Exact == "") == (d.Day == 0) {
			return EditResult{}, invalid("changes.date", "needs a date or a day, not both")
		}
		if d.Exact != "" {
			if t, err := time.Parse(time.DateOnly, d.Exact); err != nil || t.Year() < 1900 {
				return EditResult{}, invalid("changes.date.date", "is not a real date")
			}
		} else if d.Day < 1 || d.Day > 31 {
			return EditResult{}, invalid("changes.date.day", "must be 1 to 31")
		}
	}
	return x.apply(ctx, userID, id, EditActionEdit, fields, t, true, func(cur rowState) (rowState, error) {
		return editState(cur, ch, reval)
	})
}

// SkipRows leaves the target rows out of the import. t is the target in userID's import id. It is
// one history step, with the result and errors of EditRows.
func (x Imports) SkipRows(ctx context.Context, userID, id int64, t RowTarget) (EditResult, error) {
	return x.apply(ctx, userID, id, EditActionSkip, nil, t, false, func(cur rowState) (rowState, error) {
		cur.Skipped = true
		return cur, nil
	})
}

// RestoreRows puts skipped rows back. t is the target in userID's import id. It is one history
// step, with the result and errors of EditRows.
func (x Imports) RestoreRows(ctx context.Context, userID, id int64, t RowTarget) (EditResult, error) {
	return x.apply(ctx, userID, id, EditActionRestore, nil, t, false, func(cur rowState) (rowState, error) {
		cur.Skipped = false
		return cur, nil
	})
}

// RevertRows puts the target rows back to the cells the file had, checked
// again, and clears their edited and skipped marks. t is the target in userID's import id and reval
// does the check, against the names userID has now. It is one history step, with the result and
// errors of EditRows.
func (x Imports) RevertRows(ctx context.Context, userID, id int64, t RowTarget, reval Revalidate) (EditResult, error) {
	return x.apply(ctx, userID, id, EditActionRevert, nil, t, false, func(cur rowState) (rowState, error) {
		if cur.Original == nil {
			return cur, nil
		}
		var cells []string
		if err := json.Unmarshal([]byte(*cur.Original), &cells); err != nil {
			return cur, nil
		}
		row, issues := reval(cur.Sheet, cells)
		return finishState(cur, row, issues), nil
	})
}

// finishState keeps the identity and the upload's cells of cur, takes the
// parsed values and issues of row, clears the skipped mark (an edit puts it
// back) and sets edited from how the cells compare with the upload.
func finishState(cur rowState, row ImportRow, issues []ImportIssue) rowState {
	row.Sheet, row.RowNumber = cur.Sheet, cur.RowNumber
	row.Original, row.Skipped = cur.Original, false
	row.Edited = cur.Original != nil && row.Cells != nil && *row.Cells != *cur.Original
	for i := range issues {
		issues[i].Sheet, issues[i].RowNumber = cur.Sheet, cur.RowNumber
	}
	return rowState{ImportRow: row, Issues: issues}
}

// editState returns cur with the changes in ch written into its cells and checked again by reval.
// cur comes back unchanged when a day of month can't be applied to it. A field of the other sheet,
// or a category or source that doesn't exist, is a validation error.
func editState(cur rowState, ch RowChanges, reval Revalidate) (rowState, error) {
	var cells []string
	if cur.Cells != nil {
		if err := json.Unmarshal([]byte(*cur.Cells), &cells); err != nil {
			return cur, err
		}
	}
	cells = append([]string{}, cells...)
	for len(cells) < 6 {
		cells = append(cells, "")
	}
	income := cur.Sheet == SheetIncome
	// set replaces the text of cell col.
	set := func(col int, v string) { cells[col] = v }
	// cent returns the amount v points at as a cell's text.
	cent := func(v *int64) string { return fmtCents(*v) }

	if ch.Date != nil {
		if ch.Date.Exact != "" {
			set(0, ch.Date.Exact)
		} else {
			if cur.Date == nil {
				return cur, nil // no readable month to put the day in
			}
			moved, ok := dayOfMonthDate(*cur.Date, ch.Date.Day)
			if !ok {
				return cur, nil
			}
			set(0, moved)
		}
	}
	if income {
		if ch.Category != nil || ch.Merchant != nil || ch.Amount != nil {
			return cur, invalid("changes", "has fields that only apply to the Expenses sheet")
		}
		if ch.Source != nil {
			set(1, *ch.Source)
		}
		if ch.Gross != nil {
			set(2, cent(ch.Gross))
		}
		if ch.Taxable != nil {
			set(3, cent(ch.Taxable))
		}
		if ch.Net != nil {
			set(4, cent(ch.Net))
		}
		if ch.Note != nil {
			set(5, *ch.Note)
		}
	} else {
		if ch.Source != nil || ch.Gross != nil || ch.Taxable != nil || ch.Net != nil {
			return cur, invalid("changes", "has fields that only apply to the Income sheet")
		}
		if ch.Category != nil {
			set(1, *ch.Category)
		}
		if ch.Merchant != nil {
			set(2, *ch.Merchant)
		}
		if ch.Amount != nil {
			set(3, cent(ch.Amount))
		}
		if ch.Note != nil {
			set(4, *ch.Note)
		}
	}

	row, issues := reval(cur.Sheet, cells)
	// A name that does not exist is a bad request, not a row that quietly
	// turns into a problem.
	for _, is := range issues {
		if is.Code == "unknown_category" && ch.Category != nil {
			return cur, invalid("changes.category", "is not an existing category")
		}
		if is.Code == "unknown_income_source" && ch.Source != nil {
			return cur, invalid("changes.source", "is not an existing income source")
		}
	}
	next := finishState(cur, row, issues)
	next.Skipped = cur.Skipped
	return next, nil
}

// fmtCents mirrors imports.FormatCents (the store cannot import that package). c may be negative.
func fmtCents(c int64) string {
	sign := ""
	if c < 0 {
		sign, c = "-", -c
	}
	return fmt.Sprintf("%s%d.%02d", sign, c/100, c%100)
}

// sameState reports whether a and b have the same cells, issues and marks. The parsed values follow
// from the cells, so they aren't compared.
func sameState(a, b rowState) bool {
	if a.Ready != b.Ready || a.Skipped != b.Skipped || a.Edited != b.Edited {
		return false
	}
	if (a.Cells == nil) != (b.Cells == nil) || (a.Cells != nil && *a.Cells != *b.Cells) {
		return false
	}
	ja, _ := json.Marshal(issueJSON(a.Issues))
	jb, _ := json.Marshal(issueJSON(b.Issues))
	return string(ja) == string(jb)
}

type issueRec struct {
	Column  string `json:"column"`
	Code    string `json:"code"`
	Value   string `json:"value"`
	Message string `json:"message"`
}

// issueJSON returns is in the form snapshots store it. The sheet and row number are left out, since
// the snapshot has them.
func issueJSON(is []ImportIssue) []issueRec {
	out := make([]issueRec, len(is))
	for i, x := range is {
		out[i] = issueRec{x.Column, x.Code, x.Value, x.Message}
	}
	return out
}

// apply runs an action over the target in one transaction and records one
// history step for the rows that changed. action is the EditAction to record and fields the names
// of the fields it sets, nil unless it is an edit. needSheet requires the target to be on one
// sheet, and mutate gives each row's new state. An action that changes nothing records no step and
// keeps the redo. It returns ErrNotFound when userID has no import id, and ErrImportWrongStatus
// when it isn't in review.
func (x Imports) apply(ctx context.Context, userID, id int64, action string, fields []string,
	t RowTarget, needSheet bool, mutate mutator) (EditResult, error) {
	tx, err := x.DB.BeginTx(ctx, nil)
	if err != nil {
		return EditResult{}, err
	}
	defer tx.Rollback()
	if _, err := reviewImport(ctx, tx, userID, id); err != nil {
		return EditResult{}, err
	}
	rows, err := selectTarget(ctx, tx, userID, id, t, needSheet)
	if err != nil {
		return EditResult{}, err
	}

	type change struct{ before, after rowState }
	var changes []change
	for _, cur := range rows {
		next, err := mutate(cur)
		if err != nil {
			return EditResult{}, err
		}
		if !sameState(cur, next) {
			changes = append(changes, change{cur, next})
		}
	}
	res := EditResult{Matched: len(rows), Changed: len(changes), Unchanged: len(rows) - len(changes)}

	if len(changes) > 0 {
		// A new step ends any redo.
		if _, err := tx.ExecContext(ctx, `DELETE FROM import_edits WHERE import_id = ? AND undone = 1`, id); err != nil {
			return EditResult{}, err
		}
		fj, _ := json.Marshal(append([]string{}, fields...))
		er, err := tx.ExecContext(ctx, `INSERT INTO import_edits (import_id, user_id, seq, action, fields, rows_changed)
			VALUES (?, ?, (SELECT coalesce(max(seq), 0) + 1 FROM import_edits WHERE import_id = ?), ?, ?, ?)`,
			id, userID, id, action, string(fj), len(changes))
		if err != nil {
			return EditResult{}, err
		}
		editID, err := er.LastInsertId()
		if err != nil {
			return EditResult{}, err
		}
		for _, c := range changes {
			if err := writeSnapshot(ctx, tx, editID, id, c.before); err != nil {
				return EditResult{}, err
			}
			if err := writeRow(ctx, tx, userID, id, c.after); err != nil {
				return EditResult{}, err
			}
			if !c.after.Ready {
				res.StillWithProblems++
			}
		}
		if err := trimHistory(ctx, tx, id); err != nil {
			return EditResult{}, err
		}
		if err := recount(ctx, tx, userID, id); err != nil {
			return EditResult{}, err
		}
	}
	if res.History, err = history(ctx, tx, id); err != nil {
		return EditResult{}, err
	}
	if res.Import, err = getImport(ctx, tx, userID, id); err != nil {
		return EditResult{}, err
	}
	return res, tx.Commit()
}

// writeSnapshot stores s in tx: a row's state on the other side of step editID, in import importID's
// history.
func writeSnapshot(ctx context.Context, tx *sql.Tx, editID, importID int64, s rowState) error {
	ij, _ := json.Marshal(issueJSON(s.Issues))
	_, err := tx.ExecContext(ctx, `INSERT INTO import_edit_rows
		(edit_id, import_id, sheet, row_number, ready, skipped, edited, occurred_on, category, merchant,
		 source, amount_cents, gross_cents, gross_taxable_cents, net_cents, note, cells, issues)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		editID, importID, s.Sheet, s.RowNumber, s.Ready, s.Skipped, s.Edited, s.Date, s.Category,
		s.Merchant, s.Source, s.Amount, s.Gross, s.Taxable, s.Net, s.Note, s.Cells, string(ij))
	return err
}

// writeRow stores a row's state and replaces its issues. The row is the one s names, in userID's
// import id. It writes in tx.
func writeRow(ctx context.Context, tx *sql.Tx, userID, id int64, s rowState) error {
	if _, err := tx.ExecContext(ctx, `UPDATE import_rows SET ready = ?, skipped = ?, edited = ?,
			occurred_on = ?, category = ?, merchant = ?, source = ?, amount_cents = ?, gross_cents = ?,
			gross_taxable_cents = ?, net_cents = ?, note = ?, cells = ?
		WHERE import_id = ? AND user_id = ? AND sheet = ? AND row_number = ?`,
		s.Ready, s.Skipped, s.Edited, s.Date, s.Category, s.Merchant, s.Source, s.Amount, s.Gross,
		s.Taxable, s.Net, s.Note, s.Cells, id, userID, s.Sheet, s.RowNumber); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM import_issues
		WHERE import_id = ? AND user_id = ? AND sheet = ? AND row_number = ?`,
		id, userID, s.Sheet, s.RowNumber); err != nil {
		return err
	}
	for _, is := range s.Issues {
		if _, err := tx.ExecContext(ctx, `INSERT INTO import_issues
			(import_id, user_id, sheet, row_number, column_name, code, value, message)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			id, userID, s.Sheet, s.RowNumber, is.Column, is.Code, is.Value, is.Message); err != nil {
			return err
		}
	}
	return nil
}

// recount refreshes the import's ready and problem counts. rows_ready counts
// every ready row (skipped too) so the table's CHECK holds; the figure shown
// to users subtracts the skipped ones (importCols). id is the import and userID its owner. It
// writes in tx.
func recount(ctx context.Context, tx *sql.Tx, userID, id int64) error {
	_, err := tx.ExecContext(ctx, `UPDATE imports SET
		rows_ready = (SELECT count(*) FROM import_rows WHERE import_id = imports.id AND ready = 1),
		rows_with_problems = (SELECT count(*) FROM import_rows WHERE import_id = imports.id AND ready = 0)
		WHERE id = ? AND user_id = ?`, id, userID)
	return err
}

// trimHistory drops the oldest steps while the import is over a cap. id is the import, already
// checked to be the user's. It works in tx and marks the history as trimmed.
func trimHistory(ctx context.Context, tx *sql.Tx, id int64) error {
	for {
		var steps, snaps int
		if err := tx.QueryRowContext(ctx, `SELECT
			(SELECT count(*) FROM import_edits WHERE import_id = ?),
			(SELECT count(*) FROM import_edit_rows WHERE import_id = ?)`, id, id).Scan(&steps, &snaps); err != nil {
			return err
		}
		if steps <= MaxEditSteps && snaps <= MaxEditSnapshots {
			return nil
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM import_edits WHERE id =
			(SELECT id FROM import_edits WHERE import_id = ? ORDER BY seq LIMIT 1)`, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE imports SET history_trimmed = 1 WHERE id = ?`, id); err != nil {
			return err
		}
	}
}

// history returns the edit history of import id, which must already be checked to be the user's. q
// is the database or a transaction.
func history(ctx context.Context, q querier, id int64) (EditHistory, error) {
	h := EditHistory{Items: []EditStep{}}
	if err := q.QueryRowContext(ctx, `SELECT history_trimmed FROM imports WHERE id = ?`, id).Scan(&h.Trimmed); err != nil {
		return h, err
	}
	rows, err := q.QueryContext(ctx, `SELECT seq, action, fields, rows_changed, created_at, undone
		FROM import_edits WHERE import_id = ? ORDER BY seq DESC`, id)
	if err != nil {
		return h, err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			s      EditStep
			fj, ts string
		)
		if err := rows.Scan(&s.ID, &s.Action, &fj, &s.RowsChanged, &ts, &s.Undone); err != nil {
			return h, err
		}
		if err := json.Unmarshal([]byte(fj), &s.Fields); err != nil || s.Fields == nil {
			s.Fields = []string{}
		}
		if s.CreatedAt, err = parseTS(ts); err != nil {
			return h, err
		}
		if s.Undone {
			h.CanRedo = true
		} else {
			h.CanUndo = true
		}
		h.Items = append(h.Items, s)
	}
	return h, rows.Err()
}

// Edits returns the import's history. The import must be in review. ErrNotFound means userID has no
// import id, and any other status is ErrImportWrongStatus.
func (x Imports) Edits(ctx context.Context, userID, id int64) (EditHistory, error) {
	if _, err := reviewImport(ctx, x.DB, userID, id); err != nil {
		return EditHistory{}, err
	}
	return history(ctx, x.DB, id)
}

// UndoEdit puts back the rows of the latest step. Only that one step is kept
// for redo: an earlier undone step is dropped. ErrNothingToUndo means there is no step left.
// ErrNotFound means userID has no import id, and an import that isn't in review is
// ErrImportWrongStatus.
func (x Imports) UndoEdit(ctx context.Context, userID, id int64) (EditResult, error) {
	return x.swap(ctx, userID, id, false)
}

// RedoEdit brings back the step that was just undone. ErrNothingToRedo means there is none.
// ErrNotFound means userID has no import id, and an import that isn't in review is
// ErrImportWrongStatus.
func (x Imports) RedoEdit(ctx context.Context, userID, id int64) (EditResult, error) {
	return x.swap(ctx, userID, id, true)
}

// swap exchanges the rows of one step with their snapshots, in one transaction, so the step can be
// swapped back later. redo picks the undone step; otherwise it is the latest one in effect. id is
// an import of userID's that must be in review.
func (x Imports) swap(ctx context.Context, userID, id int64, redo bool) (EditResult, error) {
	tx, err := x.DB.BeginTx(ctx, nil)
	if err != nil {
		return EditResult{}, err
	}
	defer tx.Rollback()
	if _, err := reviewImport(ctx, tx, userID, id); err != nil {
		return EditResult{}, err
	}
	var editID int64
	if redo {
		err = tx.QueryRowContext(ctx, `SELECT id FROM import_edits WHERE import_id = ? AND undone = 1`, id).Scan(&editID)
		if errors.Is(err, sql.ErrNoRows) {
			return EditResult{}, ErrNothingToRedo
		}
	} else {
		err = tx.QueryRowContext(ctx, `SELECT id FROM import_edits WHERE import_id = ? AND undone = 0
			ORDER BY seq DESC LIMIT 1`, id).Scan(&editID)
		if errors.Is(err, sql.ErrNoRows) {
			return EditResult{}, ErrNothingToUndo
		}
	}
	if err != nil {
		return EditResult{}, err
	}
	if !redo {
		// One step of redo: whatever was undone before is gone for good.
		if _, err := tx.ExecContext(ctx, `DELETE FROM import_edits WHERE import_id = ? AND undone = 1`, id); err != nil {
			return EditResult{}, err
		}
	}

	snaps, err := tx.QueryContext(ctx, `SELECT sheet, row_number, ready, skipped, edited, occurred_on, category,
			merchant, source, amount_cents, gross_cents, gross_taxable_cents, net_cents, note, cells, issues
		FROM import_edit_rows WHERE edit_id = ? ORDER BY sheet, row_number`, editID)
	if err != nil {
		return EditResult{}, err
	}
	var theirs []rowState
	for snaps.Next() {
		var (
			s                         rowState
			date, cat, mer, src, note sql.NullString
			cells                     sql.NullString
			amount, gross, tax, net   sql.NullInt64
			ij                        string
		)
		if err := snaps.Scan(&s.Sheet, &s.RowNumber, &s.Ready, &s.Skipped, &s.Edited, &date, &cat, &mer,
			&src, &amount, &gross, &tax, &net, &note, &cells, &ij); err != nil {
			snaps.Close()
			return EditResult{}, err
		}
		s.Date, s.Category, s.Merchant, s.Source = strPtr(date), strPtr(cat), strPtr(mer), strPtr(src)
		s.Amount, s.Gross, s.Taxable, s.Net = intPtr(amount), intPtr(gross), intPtr(tax), intPtr(net)
		s.Note, s.Cells = strPtr(note), strPtr(cells)
		var recs []issueRec
		if err := json.Unmarshal([]byte(ij), &recs); err != nil {
			snaps.Close()
			return EditResult{}, err
		}
		for _, r := range recs {
			s.Issues = append(s.Issues, ImportIssue{Sheet: s.Sheet, RowNumber: s.RowNumber,
				Column: r.Column, Code: r.Code, Value: r.Value, Message: r.Message})
		}
		theirs = append(theirs, s)
	}
	err = snaps.Err()
	snaps.Close()
	if err != nil {
		return EditResult{}, err
	}

	res := EditResult{Matched: len(theirs), Changed: len(theirs)}
	refs := make([]RowRef, len(theirs))
	for i, s := range theirs {
		refs[i] = RowRef{s.Sheet, s.RowNumber}
	}
	issues, err := loadIssues(ctx, tx, id, userID, refs)
	if err != nil {
		return EditResult{}, err
	}
	for _, s := range theirs {
		ref := RowRef{s.Sheet, s.RowNumber}
		r, err := scanRow(tx.QueryRowContext(ctx, `SELECT `+rowCols+` FROM import_rows r
			WHERE r.import_id = ? AND r.user_id = ? AND r.sheet = ? AND r.row_number = ?`,
			id, userID, s.Sheet, s.RowNumber))
		if err != nil {
			return EditResult{}, err
		}
		live := rowState{ImportRow: r, Issues: issues[ref]}
		s.Original = live.Original
		if _, err := tx.ExecContext(ctx, `DELETE FROM import_edit_rows WHERE edit_id = ? AND sheet = ? AND row_number = ?`,
			editID, s.Sheet, s.RowNumber); err != nil {
			return EditResult{}, err
		}
		if err := writeSnapshot(ctx, tx, editID, id, live); err != nil {
			return EditResult{}, err
		}
		if err := writeRow(ctx, tx, userID, id, s); err != nil {
			return EditResult{}, err
		}
		if !s.Ready {
			res.StillWithProblems++
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE import_edits SET undone = ? WHERE id = ?`, !redo, editID); err != nil {
		return EditResult{}, err
	}
	if err := recount(ctx, tx, userID, id); err != nil {
		return EditResult{}, err
	}
	if res.History, err = history(ctx, tx, id); err != nil {
		return EditResult{}, err
	}
	if res.Import, err = getImport(ctx, tx, userID, id); err != nil {
		return EditResult{}, err
	}
	return res, tx.Commit()
}
