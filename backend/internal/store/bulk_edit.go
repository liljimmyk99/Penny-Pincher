package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

// Bulk edit of saved entries (#294): preview or apply one set of changes to many
// expenses, refunds and income entries, stored as a batch with the previous
// values so it can be undone and redone.

const (
	// MaxBulkIDs is the longest list of entry ids a target may name per kind.
	MaxBulkIDs = 1000
	// MaxBulkEntries is the most entries one edit may change; a filter that
	// matches more is refused.
	MaxBulkEntries = 20000
	// MaxBulkItems is how many changed entries the result lists.
	MaxBulkItems = 200
	// MaxBulkBatches is how many batches are kept per user.
	MaxBulkBatches = 50
)

var (
	// ErrNotLatestBatch: only the newest batch that is not undone can be undone.
	ErrNotLatestBatch = errors.New("not the latest batch")
)

// BulkTarget is the entries an edit applies to: ids, or a filter (the search's).
type BulkTarget struct {
	ExpenseIDs []int64
	IncomeIDs  []int64
	Filter     *SearchFilter
}

// BulkChanges are the fields an edit sets; nil fields are left alone. Amount is
// the size of the amount (> 0): refunds keep their negative sign. Note "" clears.
type BulkChanges struct {
	Date       *DateChange
	CategoryID *int64
	SourceID   *int64
	Merchant   *string
	Amount     *int64
	Gross      *int64
	Taxable    *int64
	Net        *int64
	Note       *string
	// Labels to add to and remove from expenses. Refunds are left alone.
	AddLabels, RemoveLabels []int64
}

// fields lists the names of the fields set, in a fixed order.
func (c BulkChanges) fields() []string {
	var f []string
	// add appends name to the list when set is true.
	add := func(set bool, name string) {
		if set {
			f = append(f, name)
		}
	}
	add(c.Date != nil, "date")
	add(c.CategoryID != nil, "category_id")
	add(c.SourceID != nil, "source_id")
	add(c.Merchant != nil, "merchant")
	add(c.Amount != nil, "amount_cents")
	add(c.Gross != nil, "gross_cents")
	add(c.Taxable != nil, "gross_taxable_cents")
	add(c.Net != nil, "net_cents")
	add(c.Note != nil, "note")
	add(len(c.AddLabels) > 0, "add_label_ids")
	add(len(c.RemoveLabels) > 0, "remove_label_ids")
	return f
}

// EntryValues are one entry's values: what a batch stores on each side.
type EntryValues struct {
	Date       string  `json:"date"`
	Note       *string `json:"note,omitempty"`
	Confirmed  bool    `json:"confirmed"`
	CategoryID int64   `json:"category_id,omitempty"`
	MerchantID int64   `json:"merchant_id,omitempty"`
	Merchant   string  `json:"merchant,omitempty"`
	Amount     int64   `json:"amount_cents,omitempty"`
	SourceID   int64   `json:"income_source_id,omitempty"`
	Gross      int64   `json:"gross_cents,omitempty"`
	Taxable    int64   `json:"gross_taxable_cents,omitempty"`
	Net        int64   `json:"net_cents,omitempty"`
	// LabelIDs is set only by an edit that changes labels; nil leaves them alone.
	LabelIDs *[]int64 `json:"label_ids,omitempty"`
}

// sameData compares everything an edit can change (not Confirmed). It reports whether v and o are
// equal.
func (v EntryValues) sameData(o EntryValues) bool {
	a, b := v, o
	a.Confirmed, b.Confirmed = false, false
	if (a.Note == nil) != (b.Note == nil) || (a.Note != nil && *a.Note != *b.Note) {
		return false
	}
	a.Note, b.Note = nil, nil
	if (a.LabelIDs == nil) != (b.LabelIDs == nil) || (a.LabelIDs != nil && !slices.Equal(*a.LabelIDs, *b.LabelIDs)) {
		return false
	}
	a.LabelIDs, b.LabelIDs = nil, nil
	return a == b
}

// BulkItem is one changed entry, before and after.
type BulkItem struct {
	Kind          string
	ID            int64
	Before, After EntryValues
}

// BulkProblem is a check an entry would fail (the import review's rules).
type BulkProblem struct {
	Kind    string
	ID      int64
	Column  string
	Code    string
	Message string
}

// BulkProblemsError is returned by an apply when any entry fails the checks;
// nothing was written.
type BulkProblemsError struct{ Problems []BulkProblem }

// Error returns a fixed message; the details are in Problems.
func (e *BulkProblemsError) Error() string { return "entries fail the checks" }

// BulkBatch is one stored edit.
type BulkBatch struct {
	ID             int64
	Action         string
	CreatedAt      time.Time
	Fields         []string
	EntriesChanged int
	Undone         bool
}

// BulkHistory is the stored batches (newest first) and what is possible next.
type BulkHistory struct {
	Items   []BulkBatch
	CanUndo bool
	CanRedo bool
}

// BulkResult is what a preview or an apply did.
type BulkResult struct {
	DryRun           bool
	Matched          int
	Changed          int
	Unchanged        int
	CreatedMerchants []string
	Items            []BulkItem
	Problems         []BulkProblem
	Batch            *BulkBatch
	History          BulkHistory
	// Deletion is set by Delete only.
	Deletion *BulkDeletion
}

// BulkUndoResult is what an undo or redo did.
type BulkUndoResult struct {
	Restored, Skipped int
	History           BulkHistory
}

// BulkEdits reads and writes bulk edits. Every method is scoped to the given user.
type BulkEdits struct{ DB *sql.DB }

type bulkEntry struct {
	kind string
	id   int64
	vals EntryValues
}

// expenseValues returns the values of x that a batch stores.
func expenseValues(x Expense) EntryValues {
	return EntryValues{Date: x.Date, Note: x.Note, Confirmed: x.Confirmed, CategoryID: x.CategoryID,
		MerchantID: x.Merchant.ID, Merchant: x.Merchant.Name, Amount: x.AmountCents}
}

// incomeValues returns the values of e that a batch stores.
func incomeValues(e IncomeEntry) EntryValues {
	return EntryValues{Date: e.Date, Note: e.Note, Confirmed: e.Confirmed, SourceID: e.SourceID,
		Gross: e.GrossCents, Taxable: e.GrossTaxableCents, Net: e.NetCents}
}

// searchEntryValues returns the values of e, a search result of either kind, that a batch stores.
func searchEntryValues(e SearchEntry) EntryValues {
	if e.Kind == KindIncome {
		return EntryValues{Date: e.Date, Note: e.Note, Confirmed: e.Confirmed, SourceID: e.SourceID,
			Gross: e.Gross, Taxable: e.Taxable, Net: e.Net}
	}
	return EntryValues{Date: e.Date, Note: e.Note, Confirmed: e.Confirmed, CategoryID: e.CategoryID,
		MerchantID: e.Merchant.ID, Merchant: e.Merchant.Name, Amount: e.Amount}
}

// dayOfMonthDate moves date to the given day of its own month, clamped to the
// last day of a shorter month (as templates do). ok is false for an unreadable date.
func dayOfMonthDate(date string, day int) (string, bool) {
	t, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return "", false
	}
	last := time.Date(t.Year(), t.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
	return fmt.Sprintf("%04d-%02d-%02d", t.Year(), int(t.Month()), min(day, last)), true
}

// validate returns a validation error for the first bad field, or when no field is set. Whether the
// category and source exist is checked in Apply.
func (c BulkChanges) validate() error {
	if len(c.fields()) == 0 {
		return invalid("changes", "must set at least one field")
	}
	if c.Date != nil {
		switch {
		case c.Date.Exact != "":
			if err := checkDate(c.Date.Exact, "changes.date"); err != nil {
				return err
			}
		case c.Date.Day < 1 || c.Date.Day > 31:
			return invalid("changes.date", "needs an exact date or a day of month from 1 to 31")
		}
	}
	if c.Amount != nil && *c.Amount <= 0 {
		return invalid("changes.amount_cents", "must be greater than zero")
	}
	for _, f := range []struct {
		v *int64
		n string
	}{{c.Gross, "gross_cents"}, {c.Taxable, "gross_taxable_cents"}, {c.Net, "net_cents"}} {
		if f.v != nil && *f.v < 0 {
			return invalid("changes."+f.n, "must not be negative")
		}
	}
	if c.Note != nil {
		if _, err := cleanNote(c.Note); err != nil {
			return invalid("changes.note", "must be at most 500 characters")
		}
	}
	return nil
}

// validate returns a validation error unless the target names entries or a valid filter, but not
// both.
func (t BulkTarget) validate() error {
	hasIDs := len(t.ExpenseIDs) > 0 || len(t.IncomeIDs) > 0
	switch {
	case t.Filter != nil && hasIDs:
		return invalid("target", "must name entries or a filter, not both")
	case t.Filter == nil && !hasIDs:
		return invalid("target", "must name entries or a filter")
	case len(t.ExpenseIDs) > MaxBulkIDs || len(t.IncomeIDs) > MaxBulkIDs:
		return invalid("target", "names too many entries")
	}
	if t.Filter != nil {
		return t.Filter.Validate()
	}
	return nil
}

// resolve loads the target's entries, in result order. It reads userID's entries in tx, with
// repeated ids counted once. An id that isn't the user's, or a filter matching more than
// MaxBulkEntries, is a validation error.
func (t BulkTarget) resolve(ctx context.Context, tx *sql.Tx, userID int64) ([]bulkEntry, error) {
	var out []bulkEntry
	if t.Filter != nil {
		rows, err := searchRows(ctx, tx, userID, *t.Filter, 0, MaxBulkEntries+1)
		if err != nil {
			return nil, err
		}
		if len(rows) > MaxBulkEntries {
			return nil, invalid("target.filter", "matches too many entries; narrow the filter")
		}
		for _, r := range rows {
			out = append(out, bulkEntry{r.Kind, r.ID, searchEntryValues(r)})
		}
		return out, nil
	}
	seen := map[string]bool{}
	for _, id := range t.ExpenseIDs {
		if seen["e"+fmt.Sprint(id)] {
			continue
		}
		seen["e"+fmt.Sprint(id)] = true
		x, err := getExpense(ctx, tx, userID, id)
		if errors.Is(err, ErrNotFound) {
			return nil, invalid("target.expense_ids", "has an entry that does not exist")
		}
		if err != nil {
			return nil, err
		}
		out = append(out, bulkEntry{KindExpense, id, expenseValues(x)})
	}
	for _, id := range t.IncomeIDs {
		if seen["i"+fmt.Sprint(id)] {
			continue
		}
		seen["i"+fmt.Sprint(id)] = true
		e, err := getIncomeEntry(ctx, tx, userID, id)
		if errors.Is(err, ErrNotFound) {
			return nil, invalid("target.income_ids", "has an entry that does not exist")
		}
		if err != nil {
			return nil, err
		}
		out = append(out, bulkEntry{KindIncome, id, incomeValues(e)})
	}
	return out, nil
}

// nameMap returns the names of userID's rows in table by id, read in tx. table is a constant:
// categories or income_sources.
func nameMap(ctx context.Context, tx *sql.Tx, userID int64, table string) (map[int64]string, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id, name FROM `+table+` WHERE user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		var (
			id int64
			n  string
		)
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

// Apply previews (dryRun) or applies the changes to the target in one
// transaction. reval is the import review's row check. t is the target among userID's entries and
// ch the changes. Changed entries become confirmed, and ones that would stay the same are left
// alone and not counted as changed. A preview returns the entries that fail the checks in Problems;
// an apply writes nothing and returns a *BulkProblemsError. A bad target or change, or a field that
// doesn't apply to every entry, is a validation error.
func (b BulkEdits) Apply(ctx context.Context, userID int64, t BulkTarget, ch BulkChanges, dryRun bool, reval Revalidate) (BulkResult, error) {
	if err := ch.validate(); err != nil {
		return BulkResult{}, err
	}
	if err := t.validate(); err != nil {
		return BulkResult{}, err
	}
	var note *string
	if ch.Note != nil {
		note, _ = cleanNote(ch.Note)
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
	res := BulkResult{DryRun: dryRun, Matched: len(entries), CreatedMerchants: []string{},
		Items: []BulkItem{}, Problems: []BulkProblem{}}
	if len(entries) == 0 {
		res.History, err = bulkHistory(ctx, tx, userID)
		return res, err
	}

	var hasExp, hasInc bool
	for _, e := range entries {
		hasExp = hasExp || e.kind == KindExpense
		hasInc = hasInc || e.kind == KindIncome
	}
	labelling := len(ch.AddLabels) > 0 || len(ch.RemoveLabels) > 0
	expOnly := ch.CategoryID != nil || ch.Merchant != nil || ch.Amount != nil || labelling
	incOnly := ch.SourceID != nil || ch.Gross != nil || ch.Taxable != nil || ch.Net != nil
	switch {
	case hasExp && hasInc && (expOnly || incOnly):
		return BulkResult{}, invalid("changes", "only date and note apply to expenses and income together")
	case hasExp && incOnly:
		return BulkResult{}, invalid("changes", "has fields that only apply to income entries")
	case hasInc && expOnly:
		return BulkResult{}, invalid("changes", "has fields that only apply to expenses")
	}

	cats, err := nameMap(ctx, tx, userID, "categories")
	if err != nil {
		return BulkResult{}, err
	}
	srcs, err := nameMap(ctx, tx, userID, "income_sources")
	if err != nil {
		return BulkResult{}, err
	}
	if ch.CategoryID != nil {
		if _, ok := cats[*ch.CategoryID]; !ok {
			return BulkResult{}, invalid("changes.category_id", "is not one of your categories")
		}
	}
	if ch.SourceID != nil {
		if _, ok := srcs[*ch.SourceID]; !ok {
			return BulkResult{}, invalid("changes.source_id", "is not one of your income sources")
		}
	}
	if err := checkLabels(ctx, tx, userID, ch.AddLabels, "changes.add_label_ids"); err != nil {
		return BulkResult{}, err
	}
	if err := checkLabels(ctx, tx, userID, ch.RemoveLabels, "changes.remove_label_ids"); err != nil {
		return BulkResult{}, err
	}
	var merchant Merchant
	if ch.Merchant != nil {
		name, err := cleanMerchantName(*ch.Merchant, "changes.merchant")
		if err != nil {
			return BulkResult{}, err
		}
		err = tx.QueryRowContext(ctx, `SELECT id, name FROM merchants WHERE user_id = ? AND name = ?`,
			userID, name).Scan(&merchant.ID, &merchant.Name)
		if errors.Is(err, sql.ErrNoRows) {
			if merchant, err = resolveMerchant(ctx, tx, userID, name); err != nil {
				return BulkResult{}, err
			}
			res.CreatedMerchants = append(res.CreatedMerchants, merchant.Name)
		} else if err != nil {
			return BulkResult{}, err
		}
	}

	var changed []bulkItem
	for _, e := range entries {
		after := e.vals
		if d := ch.Date; d != nil {
			if d.Exact != "" {
				after.Date = d.Exact
			} else if moved, ok := dayOfMonthDate(after.Date, d.Day); ok {
				after.Date = moved
			}
		}
		if ch.Note != nil {
			after.Note = note
		}
		if e.kind == KindExpense {
			if ch.CategoryID != nil {
				after.CategoryID = *ch.CategoryID
			}
			if ch.Merchant != nil {
				after.MerchantID, after.Merchant = merchant.ID, merchant.Name
			}
			if ch.Amount != nil {
				after.Amount = *ch.Amount
				if e.vals.Amount < 0 {
					after.Amount = -*ch.Amount
				}
			}
		} else {
			if ch.SourceID != nil {
				after.SourceID = *ch.SourceID
			}
			if ch.Gross != nil {
				after.Gross = *ch.Gross
			}
			if ch.Taxable != nil {
				after.Taxable = *ch.Taxable
			}
			if ch.Net != nil {
				after.Net = *ch.Net
			}
		}
		before := e.vals
		// Labelling alone never confirms an entry.
		edited := !after.sameData(before)
		if labelling && e.kind == KindExpense && before.Amount > 0 {
			cur, next, err := editedLabels(ctx, tx, userID, e.id, ch.AddLabels, ch.RemoveLabels)
			if err != nil {
				return BulkResult{}, err
			}
			if !slices.Equal(cur, next) {
				before.LabelIDs, after.LabelIDs = &cur, &next
			}
		}
		if after.sameData(before) {
			res.Unchanged++
			continue
		}
		if edited {
			after.Confirmed = true
		}
		changed = append(changed, bulkItem{e.kind, e.id, before, after})
	}
	res.Changed = len(changed)

	for _, c := range changed {
		for _, is := range checkBulkEntry(c, cats, srcs, reval) {
			res.Problems = append(res.Problems, BulkProblem{Kind: c.kind, ID: c.id, Column: is.Column,
				Code: is.Code, Message: is.Message})
		}
	}
	for i, c := range changed {
		if i >= MaxBulkItems {
			break
		}
		res.Items = append(res.Items, BulkItem{Kind: c.kind, ID: c.id, Before: c.before, After: c.after})
	}
	if len(res.Problems) > 0 && !dryRun {
		return BulkResult{}, &BulkProblemsError{Problems: res.Problems}
	}
	if dryRun || len(res.Problems) > 0 {
		res.History, err = bulkHistory(ctx, tx, userID)
		return res, err
	}

	for _, c := range changed {
		if err := writeEntry(ctx, tx, userID, c.kind, c.id, c.after); err != nil {
			return BulkResult{}, mapConstraint(err)
		}
	}
	if len(changed) > 0 {
		batch, err := storeBatch(ctx, tx, userID, ch.fields(), changed)
		if err != nil {
			return BulkResult{}, err
		}
		res.Batch = &batch
	}
	if res.History, err = bulkHistory(ctx, tx, userID); err != nil {
		return BulkResult{}, err
	}
	return res, tx.Commit()
}

type bulkItem struct {
	kind          string
	id            int64
	before, after EntryValues
}

// checkBulkEntry runs the import review's checks on the entry's new values. c is the changed entry,
// cats and srcs are the category and source names by id, and reval is the check. It returns the
// problems found.
func checkBulkEntry(c bulkItem, cats, srcs map[int64]string, reval Revalidate) []ImportIssue {
	a := c.after
	note := ""
	if a.Note != nil {
		note = *a.Note
	}
	var cells []string
	sheet := SheetExpenses
	if c.kind == KindIncome {
		sheet = SheetIncome
		cells = []string{a.Date, srcs[a.SourceID], fmtCents(a.Gross), fmtCents(a.Taxable), fmtCents(a.Net), note}
	} else {
		cells = []string{a.Date, cats[a.CategoryID], a.Merchant, fmtCents(a.Amount), note}
	}
	_, issues := reval(sheet, cells)
	return issues
}

// writeEntry stores v in userID's entry id, in tx. kind picks the table. A missing entry is not an
// error.
func writeEntry(ctx context.Context, tx *sql.Tx, userID int64, kind string, id int64, v EntryValues) error {
	if kind == KindIncome {
		_, err := tx.ExecContext(ctx, `UPDATE income_entries SET income_source_id = ?, received_on = ?,
			gross_cents = ?, gross_taxable_cents = ?, net_cents = ?, note = ?, confirmed = ?, updated_at = `+nowSQL+`
			WHERE id = ? AND user_id = ?`,
			v.SourceID, v.Date, v.Gross, v.Taxable, v.Net, v.Note, v.Confirmed, id, userID)
		return err
	}
	_, err := tx.ExecContext(ctx, `UPDATE expenses SET occurred_on = ?, amount_cents = ?, category_id = ?,
		merchant_id = ?, note = ?, confirmed = ?, updated_at = `+nowSQL+` WHERE id = ? AND user_id = ?`,
		v.Date, v.Amount, v.CategoryID, v.MerchantID, v.Note, v.Confirmed, id, userID)
	if err != nil || v.LabelIDs == nil {
		return err
	}
	return setLabels(ctx, tx, userID, id, *v.LabelIDs)
}

// editedLabels returns the labels userID's expense id has, and what they become after adding add
// and removing remove. Both lists are sorted.
func editedLabels(ctx context.Context, tx *sql.Tx, userID, id int64, add, remove []int64) (cur, next []int64, err error) {
	var s string
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(group_concat(label_id), '') FROM expense_labels
		WHERE expense_id = ? AND user_id = ?`, id, userID).Scan(&s); err != nil {
		return nil, nil, err
	}
	cur = parseIDs(s)
	next = append(append([]int64{}, cur...), add...)
	next = slices.DeleteFunc(next, func(x int64) bool { return slices.Contains(remove, x) })
	slices.Sort(next)
	return cur, slices.Compact(next), nil
}

// insertBatch adds a batch to the history, dropping the one waiting for redo
// and trimming old batches. snapshot is a delete's rows, nil for an edit. action is a BulkAction,
// fields the JSON array of field names and n the number of entries. It writes in tx for userID and
// returns the stored batch.
func insertBatch(ctx context.Context, tx *sql.Tx, userID int64, action, fields string, n int, snapshot any) (BulkBatch, error) {
	if _, err := tx.ExecContext(ctx, `DELETE FROM bulk_edits WHERE user_id = ? AND undone = 1`, userID); err != nil {
		return BulkBatch{}, err
	}
	res, err := tx.ExecContext(ctx, `INSERT INTO bulk_edits (user_id, action, fields, entries_changed, snapshot)
		VALUES (?, ?, ?, ?, ?)`, userID, action, fields, n, snapshot)
	if err != nil {
		return BulkBatch{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return BulkBatch{}, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM bulk_edits WHERE user_id = ? AND id NOT IN
		(SELECT id FROM bulk_edits WHERE user_id = ? ORDER BY id DESC LIMIT ?)`, userID, userID, MaxBulkBatches); err != nil {
		return BulkBatch{}, err
	}
	return getBatch(ctx, tx, userID, id)
}

// storeBatch records an edit and its entries' values. fields are the names of the fields set and
// items the changed entries. It writes in tx for userID, after the entries themselves, and returns
// the stored batch.
func storeBatch(ctx context.Context, tx *sql.Tx, userID int64, fields []string, items []bulkItem) (BulkBatch, error) {
	fj, _ := json.Marshal(fields)
	batch, err := insertBatch(ctx, tx, userID, BulkActionEdit, string(fj), len(items), nil)
	if err != nil {
		return BulkBatch{}, err
	}
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO bulk_edit_entries
		(edit_id, user_id, kind, entry_id, before, after, entry_created) VALUES (?, ?, ?, ?, ?, ?, CASE ?
		WHEN 'income' THEN (SELECT created_at FROM income_entries WHERE id = ? AND user_id = ?)
		ELSE (SELECT created_at FROM expenses WHERE id = ? AND user_id = ?) END)`)
	if err != nil {
		return BulkBatch{}, err
	}
	defer stmt.Close()
	for _, it := range items {
		bj, _ := json.Marshal(it.before)
		aj, _ := json.Marshal(it.after)
		if _, err := stmt.ExecContext(ctx, batch.ID, userID, it.kind, it.id, string(bj), string(aj),
			it.kind, it.id, userID, it.id, userID); err != nil {
			return BulkBatch{}, err
		}
	}
	return batch, nil
}

// scanBatch reads the current row of s, a *sql.Row or *sql.Rows whose Scan reads id, action,
// fields, entries_changed, undone and created_at. Unreadable fields give an empty list.
func scanBatch(s interface{ Scan(...any) error }) (BulkBatch, error) {
	var (
		bt     BulkBatch
		fields string
		at     string
	)
	if err := s.Scan(&bt.ID, &bt.Action, &fields, &bt.EntriesChanged, &bt.Undone, &at); err != nil {
		return BulkBatch{}, err
	}
	_ = json.Unmarshal([]byte(fields), &bt.Fields)
	if bt.Fields == nil {
		bt.Fields = []string{}
	}
	bt.CreatedAt, _ = time.Parse("2006-01-02T15:04:05.000Z", at)
	return bt, nil
}

// getBatch returns userID's batch id, read through q, the database or a transaction, or
// ErrNotFound.
func getBatch(ctx context.Context, q querier, userID, id int64) (BulkBatch, error) {
	bt, err := scanBatch(q.QueryRowContext(ctx,
		`SELECT id, action, fields, entries_changed, undone, created_at FROM bulk_edits WHERE id = ? AND user_id = ?`, id, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return BulkBatch{}, ErrNotFound
	}
	return bt, err
}

// bulkHistory returns userID's stored batches, newest first, read through q, the database or a
// transaction.
func bulkHistory(ctx context.Context, q querier, userID int64) (BulkHistory, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, action, fields, entries_changed, undone, created_at FROM bulk_edits
		WHERE user_id = ? ORDER BY id DESC LIMIT ?`, userID, MaxBulkBatches)
	if err != nil {
		return BulkHistory{}, err
	}
	defer rows.Close()
	h := BulkHistory{Items: []BulkBatch{}}
	for rows.Next() {
		bt, err := scanBatch(rows)
		if err != nil {
			return BulkHistory{}, err
		}
		h.Items = append(h.Items, bt)
		if bt.Undone {
			h.CanRedo = true
		} else {
			h.CanUndo = true
		}
	}
	return h, rows.Err()
}

// List returns the stored batches, newest first. userID is whose batches to read.
func (b BulkEdits) List(ctx context.Context, userID int64) (BulkHistory, error) {
	return bulkHistory(ctx, b.DB, userID)
}

// Undo restores the previous values of the newest batch that is not undone. id must be that batch
// of userID's, else ErrNotLatestBatch, or ErrNotFound when there is no such batch. The result
// counts the entries put back and the ones skipped.
func (b BulkEdits) Undo(ctx context.Context, userID, id int64) (BulkUndoResult, error) {
	return b.swap(ctx, userID, id, false)
}

// Redo applies the batch that was undone last again. id is that batch of userID's. ErrNothingToRedo
// means it isn't undone and ErrNotFound that there is no such batch. The result counts the entries
// written, or deleted, again and the ones skipped.
func (b BulkEdits) Redo(ctx context.Context, userID, id int64) (BulkUndoResult, error) {
	return b.swap(ctx, userID, id, true)
}

// swap undoes userID's batch id or, with redo, applies it again, in one transaction. The errors are
// the ones Undo and Redo describe.
func (b BulkEdits) swap(ctx context.Context, userID, id int64, redo bool) (BulkUndoResult, error) {
	tx, err := b.DB.BeginTx(ctx, nil)
	if err != nil {
		return BulkUndoResult{}, err
	}
	defer tx.Rollback()

	bt, err := getBatch(ctx, tx, userID, id)
	if err != nil {
		return BulkUndoResult{}, err
	}
	if redo {
		if !bt.Undone {
			return BulkUndoResult{}, ErrNothingToRedo
		}
	} else {
		var newest sql.NullInt64
		if err := tx.QueryRowContext(ctx, `SELECT MAX(id) FROM bulk_edits WHERE user_id = ? AND undone = 0`,
			userID).Scan(&newest); err != nil {
			return BulkUndoResult{}, err
		}
		if bt.Undone || !newest.Valid || newest.Int64 != id {
			return BulkUndoResult{}, ErrNotLatestBatch
		}
		// Only the batch undone last can be redone.
		if _, err := tx.ExecContext(ctx, `DELETE FROM bulk_edits WHERE user_id = ? AND undone = 1`, userID); err != nil {
			return BulkUndoResult{}, err
		}
	}

	var out BulkUndoResult
	switch {
	case bt.Action != BulkActionDelete:
		out.Restored, out.Skipped, err = swapEdit(ctx, tx, userID, id, redo)
	case redo:
		out.Restored, out.Skipped, err = redoDelete(ctx, tx, userID, id)
	default:
		out.Restored, out.Skipped, err = undoDelete(ctx, tx, userID, id)
	}
	if err != nil {
		return BulkUndoResult{}, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE bulk_edits SET undone = ? WHERE id = ? AND user_id = ?`,
		!redo, id, userID); err != nil {
		return BulkUndoResult{}, err
	}
	if out.History, err = bulkHistory(ctx, tx, userID); err != nil {
		return BulkUndoResult{}, err
	}
	return out, tx.Commit()
}

// swapEdit writes an edit batch's before (or, to redo, after) values. id is the batch and userID
// its owner. It works in tx and returns how many entries were written and how many were skipped.
func swapEdit(ctx context.Context, tx *sql.Tx, userID, id int64, redo bool) (restored, skipped int, err error) {
	type rec struct {
		kind          string
		id            int64
		before, after string
		created       sql.NullString
	}
	var recs []rec
	if err := scanAll(ctx, tx, func(rows *sql.Rows) error {
		var r rec
		err := rows.Scan(&r.kind, &r.id, &r.before, &r.after, &r.created)
		recs = append(recs, r)
		return err
	}, `SELECT kind, entry_id, before, after, entry_created FROM bulk_edit_entries
		WHERE edit_id = ? AND user_id = ? ORDER BY id`, id, userID); err != nil {
		return 0, 0, err
	}
	for _, r := range recs {
		raw := r.before
		if redo {
			raw = r.after
		}
		var v EntryValues
		if err := json.Unmarshal([]byte(raw), &v); err != nil {
			return 0, 0, err
		}
		ok, err := restoreEntry(ctx, tx, userID, r.kind, r.id, r.created, v)
		if err != nil {
			return 0, 0, err
		}
		if ok {
			restored++
		} else {
			skipped++
		}
	}
	return restored, skipped, nil
}

// restoreEntry writes the values back. ok is false when the entry, or the
// category, source or merchant it points at, no longer exists. v holds the values, and id, kind and
// created name userID's entry; created guards against a reused id. It works in tx.
func restoreEntry(ctx context.Context, tx *sql.Tx, userID int64, kind string, id int64,
	created sql.NullString, v EntryValues) (bool, error) {
	var exists bool
	table, ref, refCol := "expenses", v.CategoryID, "categories"
	if kind == KindIncome {
		table, ref, refCol = "income_entries", v.SourceID, "income_sources"
	}
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+table+` WHERE id = ? AND user_id = ? AND created_at = ?)`,
		id, userID, created).Scan(&exists); err != nil || !exists {
		return false, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+refCol+` WHERE id = ? AND user_id = ?)`,
		ref, userID).Scan(&exists); err != nil || !exists {
		return false, err
	}
	if kind == KindExpense {
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM merchants WHERE id = ? AND user_id = ?)`,
			v.MerchantID, userID).Scan(&exists); err != nil || !exists {
			return false, err
		}
	}
	if err := writeEntry(ctx, tx, userID, kind, id, v); err != nil {
		return false, mapConstraint(err)
	}
	return true, nil
}
