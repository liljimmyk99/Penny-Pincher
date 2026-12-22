package store

import (
	"context"
	"database/sql"
	"strconv"
	"strings"
)

// Entry kinds in search results and bulk edits, matching the spec's SearchKind.
const (
	KindExpense = "expense" // an expense or a refund
	KindIncome  = "income"
)

// SearchFilter selects entries. Zero values mean no filter. CategoryID only
// matches expenses and SourceID only income entries; when both are set an entry
// of either kind may match. The amount range compares the size of an expense's
// amount (a refund by its absolute value) and an income entry's net.
type SearchFilter struct {
	Q           string // case-insensitive substring of merchant/source name or note
	Kind        string // "", KindExpense or KindIncome
	Year        int
	Month       int // 1-12; without Year it means that month in every year
	CategoryID  *int64
	SourceID    *int64
	MinAmount   *int64
	MaxAmount   *int64
	RefundsOnly bool
	LabelID     *int64 // expenses with the label, and the refunds linked to them; no income
	Sort        string // "" (date), "date", "name", "category", "note" or "amount"
	Order       string // "", "asc" or "desc"; "" is desc for date and amount, asc otherwise
}

// searchSortKeys maps each sort to its column in the union. Only these strings
// ever reach the ORDER BY.
var searchSortKeys = map[string]string{
	"date": "d", "name": "name COLLATE NOCASE", "category": "cat COLLATE NOCASE",
	"note": "note COLLATE NOCASE", "amount": "CASE k WHEN 'income' THEN net ELSE amount END",
}

// orderBy is the ORDER BY clause for the filter's sort. Empty notes and missing
// categories come last in either order; ties fall back to the default order.
func (f SearchFilter) orderBy() string {
	const tie = "d DESC, k ASC, id DESC"
	sort := f.Sort
	if sort == "" || sort == "date" && f.Order != "asc" {
		return tie
	}
	order := f.Order
	if order == "" {
		order = "asc"
		if sort == "date" || sort == "amount" {
			order = "desc"
		}
	}
	key := searchSortKeys[sort]
	empty := ""
	switch sort {
	case "note":
		empty = "(note IS NULL OR note = ''), "
	case "category":
		empty = "(cat IS NULL), "
	}
	return empty + key + " " + strings.ToUpper(order) + ", " + tie
}

// SearchEntry is one result row. Expense fields (CategoryID, Merchant, Amount)
// or income fields (SourceID, SourceName, Gross, Taxable, Net) are set by Kind.
type SearchEntry struct {
	Kind       string
	ID         int64
	Date       string
	Note       *string
	Confirmed  bool
	CategoryID int64
	Merchant   Merchant
	Amount     int64
	// RefundedID is the expense a linked refund refunds; 0 otherwise.
	RefundedID int64
	SourceID   int64
	SourceName string
	Gross      int64
	Taxable    int64
	Net        int64
}

// SearchCounts are the matches per kind over every page, ignoring Kind.
type SearchCounts struct{ Expenses, Income, Total int64 }

// SearchMerchant is a stored merchant matching the query, with the number and
// total of its expenses under the filter's other conditions.
type SearchMerchant struct {
	ID         int64
	Name       string
	Entries    int64
	TotalCents int64
}

// SearchResult is one page of results plus the counts and merchants group.
type SearchResult struct {
	Items      []SearchEntry
	NextCursor string
	Counts     SearchCounts
	Merchants  []SearchMerchant
}

// Search reads entries across expenses, refunds and income. Every method is
// scoped to the given user.
type Search struct{ DB *sql.DB }

const maxSearchMerchants = 20

// Validate checks the filter's values.
func (f SearchFilter) Validate() error {
	switch f.Kind {
	case "", KindExpense, KindIncome:
	default:
		return invalid("type", "must be expense or income")
	}
	if f.Year != 0 && (f.Year < 2000 || f.Year > 2100) {
		return invalid("year", "is out of range")
	}
	if f.Month != 0 && (f.Month < 1 || f.Month > 12) {
		return invalid("month", "must be 1 to 12")
	}
	if _, ok := searchSortKeys[f.Sort]; f.Sort != "" && !ok {
		return invalid("sort", "must be date, name, category, note or amount")
	}
	if f.Order != "" && f.Order != "asc" && f.Order != "desc" {
		return invalid("order", "must be asc or desc")
	}
	if len([]rune(f.Q)) > 200 {
		return invalid("q", "is too long")
	}
	if (f.MinAmount != nil && *f.MinAmount < 0) || (f.MaxAmount != nil && *f.MaxAmount < 0) {
		return invalid("amount", "must not be negative")
	}
	if f.MinAmount != nil && f.MaxAmount != nil && *f.MinAmount > *f.MaxAmount {
		return invalid("min_amount_cents", "must not be more than max_amount_cents")
	}
	return nil
}

// includes reports whether the filter can match entries of the kind at all.
// ignoreKind skips the Kind filter itself (for counts and merchants).
func (f SearchFilter) includes(kind string, ignoreKind bool) bool {
	if !ignoreKind && f.Kind != "" && f.Kind != kind {
		return false
	}
	if kind == KindIncome {
		return !f.RefundsOnly && f.LabelID == nil && !(f.CategoryID != nil && f.SourceID == nil)
	}
	return !(f.SourceID != nil && f.CategoryID == nil)
}

// searchBranch names the tables and columns of one side of the union.
type searchBranch struct {
	kind   string
	from   string
	user   string
	date   string
	amount string // the column the amount range compares
	ref    string // category_id or income_source_id
	text   []string
}

var (
	expenseBranch = searchBranch{
		kind: KindExpense,
		from: `expenses e JOIN merchants m ON m.id = e.merchant_id AND m.user_id = e.user_id`,
		user: "e.user_id", date: "e.occurred_on", amount: "abs(e.amount_cents)", ref: "e.category_id",
		text: []string{"m.name", "e.note"},
	}
	incomeBranch = searchBranch{
		kind: KindIncome,
		from: `income_entries i JOIN income_sources s ON s.id = i.income_source_id AND s.user_id = i.user_id`,
		user: "i.user_id", date: "i.received_on", amount: "i.net_cents", ref: "i.income_source_id",
		text: []string{"s.name", "i.note"},
	}
)

// where builds the conditions for one branch, starting with the user scope. b is the branch, userID
// the owner, and withQ adds the text match. It returns the condition and its arguments.
func (f SearchFilter) where(b searchBranch, userID int64, withQ bool) (string, []any) {
	conds, args := f.conds(b, withQ)
	return strings.Join(append([]string{b.user + " = ?"}, conds...), " AND "), append([]any{userID}, args...)
}

// conds are the filter's conditions for one branch, without the user scope.
// withQ adds the text match; every other filter always applies.
func (f SearchFilter) conds(b searchBranch, withQ bool) ([]string, []any) {
	var (
		conds []string
		args  []any
	)
	switch {
	case f.Year != 0 && f.Month != 0:
		lo := strconv.Itoa(f.Year) + "-" + twoDigits(f.Month)
		conds = append(conds, b.date+" >= ? AND "+b.date+" <= ?")
		args = append(args, lo+"-01", lo+"-31")
	case f.Year != 0:
		y := strconv.Itoa(f.Year)
		conds = append(conds, b.date+" >= ? AND "+b.date+" <= ?")
		args = append(args, y+"-01-01", y+"-12-31")
	case f.Month != 0:
		conds = append(conds, "substr("+b.date+", 6, 2) = ?")
		args = append(args, twoDigits(f.Month))
	}
	if b.kind == KindExpense {
		if f.CategoryID != nil {
			conds = append(conds, b.ref+" = ?")
			args = append(args, *f.CategoryID)
		}
		if f.RefundsOnly {
			conds = append(conds, "e.amount_cents < 0")
		}
		if f.LabelID != nil {
			conds = append(conds, `EXISTS (SELECT 1 FROM expense_labels x WHERE x.user_id = e.user_id
				AND x.expense_id = COALESCE(e.refunded_expense_id, e.id) AND x.label_id = ?)`)
			args = append(args, *f.LabelID)
		}
	} else if f.SourceID != nil {
		conds = append(conds, b.ref+" = ?")
		args = append(args, *f.SourceID)
	}
	if f.MinAmount != nil {
		conds = append(conds, b.amount+" >= ?")
		args = append(args, *f.MinAmount)
	}
	if f.MaxAmount != nil {
		conds = append(conds, b.amount+" <= ?")
		args = append(args, *f.MaxAmount)
	}
	if withQ && f.Q != "" {
		pat := "%" + escapeLike(f.Q) + "%"
		var ors []string
		for _, c := range b.text {
			ors = append(ors, c+` LIKE ? ESCAPE '\'`)
			args = append(args, pat)
		}
		conds = append(conds, "("+strings.Join(ors, " OR ")+")")
	}
	return conds, args
}

// twoDigits returns n, 0 to 99, padded to two digits.
func twoDigits(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}

// searchRows returns up to limit rows after skipping offset, in the filter's order. f must be valid
// and userID is whose entries to read. q is the database or a transaction.
func searchRows(ctx context.Context, q querier, userID int64, f SearchFilter, offset, limit int) ([]SearchEntry, error) {
	var (
		parts []string
		args  []any
	)
	if f.includes(KindExpense, false) {
		w, a := f.where(expenseBranch, userID, true)
		parts = append(parts, `SELECT 'expense' AS k, e.id AS id, e.occurred_on AS d, e.category_id AS ref_id,
			m.name AS name, m.id AS merchant_id, e.amount_cents AS amount, 0 AS gross, 0 AS taxable, 0 AS net,
			e.note AS note, e.confirmed AS confirmed, e.refunded_expense_id AS refunded,
			(SELECT c.name FROM categories c WHERE c.id = e.category_id AND c.user_id = e.user_id) AS cat FROM `+expenseBranch.from+` WHERE `+w)
		args = append(args, a...)
	}
	if f.includes(KindIncome, false) {
		w, a := f.where(incomeBranch, userID, true)
		parts = append(parts, `SELECT 'income' AS k, i.id AS id, i.received_on AS d, i.income_source_id AS ref_id, s.name AS name,
			0 AS merchant_id, 0 AS amount, i.gross_cents AS gross, i.gross_taxable_cents AS taxable,
			i.net_cents AS net, i.note AS note, i.confirmed AS confirmed, NULL AS refunded, NULL AS cat FROM `+incomeBranch.from+` WHERE `+w)
		args = append(args, a...)
	}
	if len(parts) == 0 {
		return nil, nil
	}
	query := `SELECT k, id, d, ref_id, name, merchant_id, amount, gross, taxable, net, note, confirmed, refunded FROM (` +
		strings.Join(parts, " UNION ALL ") + `)`
	query += ` ORDER BY ` + f.orderBy() + ` LIMIT ? OFFSET ?`
	args = append(args, limit, offset)

	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SearchEntry
	for rows.Next() {
		var (
			e    SearchEntry
			ref  int64
			name string
			mid  int64
			note sql.NullString
			orig sql.NullInt64
		)
		if err := rows.Scan(&e.Kind, &e.ID, &e.Date, &ref, &name, &mid, &e.Amount, &e.Gross, &e.Taxable,
			&e.Net, &note, &e.Confirmed, &orig); err != nil {
			return nil, err
		}
		e.Note = strPtr(note)
		e.RefundedID = orig.Int64
		if e.Kind == KindExpense {
			e.CategoryID, e.Merchant = ref, Merchant{ID: mid, Name: name}
		} else {
			e.SourceID, e.SourceName = ref, name
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// Run returns one page of matches, the counts and the merchants group. f is the filter over
// userID's entries and page the cursor and size. The merchants group is empty without a text query,
// and lists at most maxSearchMerchants. A bad filter, cursor or size is a validation error.
func (s Search) Run(ctx context.Context, userID int64, f SearchFilter, page Page) (SearchResult, error) {
	if err := f.Validate(); err != nil {
		return SearchResult{}, err
	}
	limit, err := page.limit()
	if err != nil {
		return SearchResult{}, err
	}
	// shortcut: offset paging can skip or repeat a row if entries change between pages; switch to keyset paging per sort if that matters.
	offset := 0
	if page.Cursor != "" {
		parts, err := decodeCursor(page.Cursor, 1)
		if err != nil {
			return SearchResult{}, err
		}
		if offset, err = strconv.Atoi(parts[0]); err != nil || offset < 0 {
			return SearchResult{}, invalid("cursor", "is not valid")
		}
	}

	rows, err := searchRows(ctx, s.DB, userID, f, offset, limit+1)
	if err != nil {
		return SearchResult{}, err
	}
	res := SearchResult{Items: rows}
	if len(rows) > limit {
		res.Items = rows[:limit]
		res.NextCursor = encodeCursor(strconv.Itoa(offset + limit))
	}
	if res.Items == nil {
		res.Items = []SearchEntry{}
	}

	if f.includes(KindExpense, true) {
		w, a := f.where(expenseBranch, userID, true)
		if err := s.DB.QueryRowContext(ctx, `SELECT count(*) FROM `+expenseBranch.from+` WHERE `+w, a...).
			Scan(&res.Counts.Expenses); err != nil {
			return SearchResult{}, err
		}
	}
	if f.includes(KindIncome, true) {
		w, a := f.where(incomeBranch, userID, true)
		if err := s.DB.QueryRowContext(ctx, `SELECT count(*) FROM `+incomeBranch.from+` WHERE `+w, a...).
			Scan(&res.Counts.Income); err != nil {
			return SearchResult{}, err
		}
	}
	res.Counts.Total = res.Counts.Expenses + res.Counts.Income

	res.Merchants = []SearchMerchant{}
	if f.Q != "" && f.includes(KindExpense, true) {
		// The merchant's own expenses, under every filter except the text match.
		conds, a := f.conds(expenseBranch, false)
		on := ""
		if len(conds) > 0 {
			on = " AND " + strings.Join(conds, " AND ")
		}
		args := append([]any{}, a...)
		args = append(args, userID, "%"+escapeLike(f.Q)+"%", maxSearchMerchants)
		rs, err := s.DB.QueryContext(ctx, `SELECT m.id, m.name, COUNT(e.id), COALESCE(SUM(e.amount_cents), 0)
			FROM merchants m
			LEFT JOIN expenses e ON e.merchant_id = m.id AND e.user_id = m.user_id`+on+`
			WHERE m.user_id = ? AND m.name LIKE ? ESCAPE '\'
			GROUP BY m.id ORDER BY 3 DESC, m.name LIMIT ?`, args...)
		if err != nil {
			return SearchResult{}, err
		}
		defer rs.Close()
		for rs.Next() {
			var m SearchMerchant
			if err := rs.Scan(&m.ID, &m.Name, &m.Entries, &m.TotalCents); err != nil {
				return SearchResult{}, err
			}
			res.Merchants = append(res.Merchants, m)
		}
		if err := rs.Err(); err != nil {
			return SearchResult{}, err
		}
	}
	return res, nil
}
