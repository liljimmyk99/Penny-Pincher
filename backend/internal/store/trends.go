package store

import (
	"context"
	"database/sql"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Trend group-by values and the saved-trend vocabularies.
const (
	GroupByMonth = "month"
	GroupByYear  = "year"

	MatchMerchant = "merchant"
	MatchCategory = "category"
	MatchNote     = "note"

	MeasureAmount = "amount"
	MeasureCount  = "count"

	RangeSince = "since"
	// DefaultRange is a saved trend's range when none is given.
	DefaultRange = "last_12"
)

// trendRanges are the saved-trend time ranges (column range_kind).
var trendRanges = map[string]bool{
	"last_3": true, "last_6": true, DefaultRange: true, "last_24": true, "all": true, RangeSince: true,
}

// maxTrendBuckets bounds how many periods one query may return.
const maxTrendBuckets = 1200

const maxMatchTextLen = 200

// TrendFilter selects expenses for a custom trend. Filters combine with AND;
// at least one of CategoryID, MerchantID and Text is required.
type TrendFilter struct {
	CategoryID *int64
	MerchantID *int64
	Text       string // case-insensitive substring of the note
	From, To   string // inclusive YYYY-MM-DD
	GroupBy    string // "month" (default) or "year"
	// SplitByCategory adds one zero-filled series per category to the result.
	SplitByCategory bool
}

// TrendBucket is one period of a custom trend.
type TrendBucket struct {
	Period     string // YYYY-MM or YYYY
	TotalCents int64  // net of refunds
	Count      int    // expenses only; refunds are not transactions
}

// Trend is a custom trend: every period in the range, zero-filled.
type Trend struct {
	GroupBy string
	Buckets []TrendBucket
	// LastDate is the latest matching expense's date (refunds excluded) at any
	// time, ignoring From and To. Nil when nothing ever matched.
	LastDate *string
	// Series is set only with SplitByCategory: largest total first, then
	// category sort order.
	Series []TrendSeries
}

// TrendSeries is one category's part of a split custom trend.
type TrendSeries struct {
	CategoryID int64
	TotalCents int64
	Count      int
	Buckets    []TrendBucket
}

// Trends computes custom trends in SQL. Every method is scoped to the user.
type Trends struct{ DB *sql.DB }

// Custom returns the trend for the filter. Refunds are netted into the period
// of their own date. f says which expenses of userID to match and how to group them. A bad filter,
// or a range of more than maxTrendBuckets periods, is a validation error. A category or merchant
// that isn't the user's matches nothing.
func (t Trends) Custom(ctx context.Context, userID int64, f TrendFilter) (Trend, error) {
	if f.GroupBy == "" {
		f.GroupBy = GroupByMonth
	}
	if f.GroupBy != GroupByMonth && f.GroupBy != GroupByYear {
		return Trend{}, invalid("group_by", "must be month or year")
	}
	f.Text = strings.TrimSpace(f.Text)
	if f.CategoryID == nil && f.MerchantID == nil && f.Text == "" {
		return Trend{}, invalid("filter", "needs at least one of category_id, merchant_id, text")
	}
	if utf8.RuneCountInString(f.Text) > maxMatchTextLen {
		return Trend{}, invalid("text", "must be at most 200 characters")
	}
	if err := checkDate(f.From, "from"); err != nil {
		return Trend{}, err
	}
	if err := checkDate(f.To, "to"); err != nil {
		return Trend{}, err
	}
	if f.From > f.To {
		return Trend{}, invalid("from", "must not be after to")
	}
	periods := trendPeriods(f.From, f.To, f.GroupBy)
	if len(periods) > maxTrendBuckets {
		return Trend{}, invalid("to", "range is too long")
	}

	width := 7
	if f.GroupBy == GroupByYear {
		width = 4
	}
	// The match filters, shared by the buckets and last_date queries.
	var match string
	var matchArgs []any
	if f.CategoryID != nil {
		match += ` AND e.category_id = ?`
		matchArgs = append(matchArgs, *f.CategoryID)
	}
	if f.MerchantID != nil {
		match += ` AND e.merchant_id = ?`
		matchArgs = append(matchArgs, *f.MerchantID)
	}
	if f.Text != "" {
		match += ` AND instr(lower(COALESCE(e.note, '')), lower(?)) > 0`
		matchArgs = append(matchArgs, f.Text)
	}

	// Without a split every row has category 0 and sort order 0.
	catCols, catGroup := `0, 0`, ``
	if f.SplitByCategory {
		catCols = `e.category_id, (SELECT c.sort_order FROM categories c WHERE c.id = e.category_id AND c.user_id = e.user_id)`
		catGroup = `, e.category_id`
	}
	q := `SELECT substr(e.occurred_on, 1, ?) AS period, ` + catCols + `,
	             SUM(e.amount_cents),
	             SUM(CASE WHEN e.amount_cents > 0 THEN 1 ELSE 0 END)
	        FROM expenses e
	       WHERE e.user_id = ? AND e.occurred_on BETWEEN ? AND ?` + match + `
	       GROUP BY period` + catGroup
	args := append([]any{width, userID, f.From, f.To}, matchArgs...)

	rows, err := t.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return Trend{}, err
	}
	defer rows.Close()
	index := make(map[string]int, len(periods))
	for i, p := range periods {
		index[p] = i
	}
	// zero returns one empty bucket per period, oldest first.
	zero := func() []TrendBucket {
		b := make([]TrendBucket, len(periods))
		for i, p := range periods {
			b[i].Period = p
		}
		return b
	}
	out := Trend{GroupBy: f.GroupBy, Buckets: zero()}
	series := map[int64]*TrendSeries{}
	sortOrder := map[int64]int{}
	for rows.Next() {
		var period string
		var catID int64
		var order, count int
		var total int64
		if err := rows.Scan(&period, &catID, &order, &total, &count); err != nil {
			return Trend{}, err
		}
		i := index[period]
		out.Buckets[i].TotalCents += total
		out.Buckets[i].Count += count
		if !f.SplitByCategory {
			continue
		}
		s, ok := series[catID]
		if !ok {
			s = &TrendSeries{CategoryID: catID, Buckets: zero()}
			series[catID] = s
			sortOrder[catID] = order
		}
		s.Buckets[i].TotalCents, s.Buckets[i].Count = total, count
		s.TotalCents += total
		s.Count += count
	}
	if err := rows.Err(); err != nil {
		return Trend{}, err
	}
	if f.SplitByCategory {
		out.Series = make([]TrendSeries, 0, len(series))
		for _, s := range series {
			out.Series = append(out.Series, *s)
		}
		sort.Slice(out.Series, func(i, j int) bool {
			a, b := out.Series[i], out.Series[j]
			if a.TotalCents != b.TotalCents {
				return a.TotalCents > b.TotalCents
			}
			if sortOrder[a.CategoryID] != sortOrder[b.CategoryID] {
				return sortOrder[a.CategoryID] < sortOrder[b.CategoryID]
			}
			return a.CategoryID < b.CategoryID
		})
	}

	var last sql.NullString
	if err := t.DB.QueryRowContext(ctx,
		`SELECT MAX(e.occurred_on) FROM expenses e WHERE e.user_id = ? AND e.amount_cents > 0`+match,
		append([]any{userID}, matchArgs...)...).Scan(&last); err != nil {
		return Trend{}, err
	}
	if last.Valid {
		out.LastDate = &last.String
	}
	return out, nil
}

// trendPeriods lists every period from the one containing from to the one
// containing to, oldest first. Both dates are already validated. groupBy is GroupByMonth, which
// gives YYYY-MM, or GroupByYear, which gives YYYY.
func trendPeriods(from, to, groupBy string) []string {
	if groupBy == GroupByYear {
		a, _ := strconv.Atoi(from[:4])
		b, _ := strconv.Atoi(to[:4])
		out := make([]string, 0, b-a+1)
		for y := a; y <= b; y++ {
			out = append(out, strconv.Itoa(y))
		}
		return out
	}
	cur, _ := time.Parse("2006-01", from[:7])
	end, _ := time.Parse("2006-01", to[:7])
	var out []string
	for !cur.After(end) {
		out = append(out, cur.Format("2006-01"))
		cur = cur.AddDate(0, 1, 0)
	}
	return out
}

// SavedTrend is a saved custom-trend definition. The field matching MatchType
// is set; a merchant or note trend may also set CategoryID, which narrows it.
type SavedTrend struct {
	ID              int64
	Name            string
	MatchType       string
	MerchantID      *int64
	CategoryID      *int64
	MatchText       *string
	SplitByCategory bool
	Range           string  // last_3 | last_6 | last_12 | last_24 | all | since
	SinceDate       *string // set exactly when Range is since
	Measure         string
	SortOrder       int
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

// NewSavedTrend is the input for Create.
type NewSavedTrend struct {
	Name            string
	MatchType       string
	MerchantID      *int64
	CategoryID      *int64
	MatchText       *string
	SplitByCategory bool
	Range           string // "" means DefaultRange
	SinceDate       *string
	Measure         string
	SortOrder       *int // nil appends to the end
}

// SavedTrendPatch is a partial update. Nil fields are unchanged; the Set*
// flags mark nullable fields that were sent (a nil value then clears them).
type SavedTrendPatch struct {
	Name                              *string
	MatchType                         *string
	SetMerchant, SetCategory, SetText bool
	MerchantID, CategoryID            *int64
	MatchText                         *string
	SplitByCategory                   *bool
	Range                             *string // away from since clears SinceDate
	SetSince                          bool
	SinceDate                         *string
	Measure                           *string
	SortOrder                         *int
}

// SavedTrends reads and writes the saved_trends table, scoped to the user.
type SavedTrends struct{ DB *sql.DB }

const savedTrendCols = `id, name, match_type, merchant_id, category_id, match_text, split_by_category, range_kind, since_date, measure, sort_order, created_at, updated_at`

// List returns the user's saved trends in sort order. userID is whose trends to read.
func (s SavedTrends) List(ctx context.Context, userID int64) ([]SavedTrend, error) {
	rows, err := s.DB.QueryContext(ctx,
		`SELECT `+savedTrendCols+` FROM saved_trends WHERE user_id = ? ORDER BY sort_order, id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SavedTrend{}
	for rows.Next() {
		st, err := scanSavedTrend(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, st)
	}
	return out, rows.Err()
}

// Get returns one saved trend, or ErrNotFound. userID is the owner and id the trend.
func (s SavedTrends) Get(ctx context.Context, userID, id int64) (SavedTrend, error) {
	return getSavedTrend(ctx, s.DB, userID, id)
}

// Create saves a trend. in is the new trend for userID, and the stored row is returned. Fields that
// don't fit together, or a merchant or category that isn't the user's, are validation errors; a
// name userID already uses is ErrNameTaken.
func (s SavedTrends) Create(ctx context.Context, userID int64, in NewSavedTrend) (SavedTrend, error) {
	name, err := cleanName(in.Name)
	if err != nil {
		return SavedTrend{}, err
	}
	st := SavedTrend{
		Name: name, MatchType: in.MatchType, MerchantID: in.MerchantID,
		CategoryID: in.CategoryID, MatchText: in.MatchText, SplitByCategory: in.SplitByCategory,
		Range: in.Range, SinceDate: in.SinceDate, Measure: in.Measure,
	}
	if st.Range == "" {
		st.Range = DefaultRange
	}
	if err := normalizeSavedTrend(&st); err != nil {
		return SavedTrend{}, err
	}

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return SavedTrend{}, err
	}
	defer tx.Rollback()

	if err := checkSavedTrendRefs(ctx, tx, userID, st); err != nil {
		return SavedTrend{}, err
	}
	if err := checkNameFree(ctx, tx, "saved_trends", userID, st.Name, 0); err != nil {
		return SavedTrend{}, err
	}
	if in.SortOrder != nil {
		st.SortOrder = *in.SortOrder
	} else if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(MAX(sort_order), 0) + ? FROM saved_trends WHERE user_id = ?`, sortStep, userID).
		Scan(&st.SortOrder); err != nil {
		return SavedTrend{}, err
	}
	res, err := tx.ExecContext(ctx,
		`INSERT INTO saved_trends (user_id, name, match_type, merchant_id, category_id, match_text,
		        split_by_category, range_kind, since_date, measure, sort_order)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		userID, st.Name, st.MatchType, st.MerchantID, st.CategoryID, st.MatchText,
		st.SplitByCategory, st.Range, st.SinceDate, st.Measure, st.SortOrder)
	if err != nil {
		return SavedTrend{}, mapConstraint(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return SavedTrend{}, err
	}
	out, err := getSavedTrend(ctx, tx, userID, id)
	if err != nil {
		return SavedTrend{}, err
	}
	return out, tx.Commit()
}

// Update applies a partial update. Changing the match type requires the
// matching field for the new type; the other match fields are cleared (send
// CategoryID again to keep a narrowing category). Changing Range away from
// since clears SinceDate. p holds the changes and the updated row is returned. ErrNotFound means
// userID has no saved trend id, and ErrNameTaken that another one has the name. An empty patch, or
// a result that breaks the rules of Create, is a validation error.
func (s SavedTrends) Update(ctx context.Context, userID, id int64, p SavedTrendPatch) (SavedTrend, error) {
	if p.Name == nil && p.MatchType == nil && !p.SetMerchant && !p.SetCategory && !p.SetText &&
		p.SplitByCategory == nil && p.Range == nil && !p.SetSince && p.Measure == nil && p.SortOrder == nil {
		return SavedTrend{}, invalid("body", "must set at least one field")
	}

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return SavedTrend{}, err
	}
	defer tx.Rollback()

	st, err := getSavedTrend(ctx, tx, userID, id)
	if err != nil {
		return SavedTrend{}, err
	}
	if p.Name != nil {
		if st.Name, err = cleanName(*p.Name); err != nil {
			return SavedTrend{}, err
		}
	}
	if p.Measure != nil {
		st.Measure = *p.Measure
	}
	if p.SortOrder != nil {
		st.SortOrder = *p.SortOrder
	}
	if p.MatchType != nil && *p.MatchType != st.MatchType {
		need := map[string]bool{MatchMerchant: p.SetMerchant, MatchCategory: p.SetCategory, MatchNote: p.SetText}
		if known, ok := need[*p.MatchType]; ok && !known {
			return SavedTrend{}, invalid("match_type", "changing it requires the matching field for the new type")
		}
		st.MatchType = *p.MatchType
		st.MerchantID, st.CategoryID, st.MatchText = nil, nil, nil
	}
	if p.SetMerchant {
		st.MerchantID = p.MerchantID
	}
	if p.SetCategory {
		st.CategoryID = p.CategoryID
	}
	if p.SetText {
		st.MatchText = p.MatchText
	}
	if p.SplitByCategory != nil {
		st.SplitByCategory = *p.SplitByCategory
	}
	if p.Range != nil {
		st.Range = *p.Range
		if st.Range != RangeSince {
			st.SinceDate = nil
		}
	}
	if p.SetSince {
		st.SinceDate = p.SinceDate
	}
	if err := normalizeSavedTrend(&st); err != nil {
		return SavedTrend{}, err
	}
	if err := checkSavedTrendRefs(ctx, tx, userID, st); err != nil {
		return SavedTrend{}, err
	}
	if p.Name != nil {
		if err := checkNameFree(ctx, tx, "saved_trends", userID, st.Name, id); err != nil {
			return SavedTrend{}, err
		}
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE saved_trends SET name = ?, match_type = ?, merchant_id = ?, category_id = ?, match_text = ?,
		        split_by_category = ?, range_kind = ?, since_date = ?, measure = ?, sort_order = ?, updated_at = `+nowSQL+`
		  WHERE id = ? AND user_id = ?`,
		st.Name, st.MatchType, st.MerchantID, st.CategoryID, st.MatchText,
		st.SplitByCategory, st.Range, st.SinceDate, st.Measure, st.SortOrder,
		id, userID); err != nil {
		return SavedTrend{}, mapConstraint(err)
	}
	out, err := getSavedTrend(ctx, tx, userID, id)
	if err != nil {
		return SavedTrend{}, err
	}
	return out, tx.Commit()
}

// Delete removes a saved trend, or returns ErrNotFound. userID is the owner and id the trend. No
// entry is touched.
func (s SavedTrends) Delete(ctx context.Context, userID, id int64) error {
	res, err := s.DB.ExecContext(ctx, `DELETE FROM saved_trends WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrNotFound
	}
	return nil
}

// normalizeSavedTrend validates the vocabularies, requires the match field
// that goes with MatchType (CategoryID may also narrow a merchant or note
// trend), and the split and range rules. It trims st's match text in place and returns a validation
// error for the first rule st breaks.
func normalizeSavedTrend(st *SavedTrend) error {
	if st.Measure != MeasureAmount && st.Measure != MeasureCount {
		return invalid("measure", "must be amount or count")
	}
	if st.MatchText != nil {
		t := strings.TrimSpace(*st.MatchText)
		if utf8.RuneCountInString(t) > maxMatchTextLen {
			return invalid("match_text", "must be at most 200 characters")
		}
		st.MatchText = &t
	}
	var field string
	var set bool
	switch st.MatchType {
	case MatchMerchant:
		field, set = "merchant_id", st.MerchantID != nil
	case MatchCategory:
		field, set = "category_id", st.CategoryID != nil
	case MatchNote:
		field, set = "match_text", st.MatchText != nil && *st.MatchText != ""
	default:
		return invalid("match_type", "must be merchant, category or note")
	}
	if !set {
		return invalid(field, "is required for this match_type")
	}
	if (st.MatchType != MatchMerchant && st.MerchantID != nil) ||
		(st.MatchType != MatchNote && st.MatchText != nil) {
		return invalid("match_type", "send only the field that matches it, plus an optional category_id")
	}
	if st.SplitByCategory && (st.MatchType == MatchCategory || st.CategoryID != nil) {
		return invalid("split_by_category", "only for a merchant or note trend without a category_id")
	}
	if !trendRanges[st.Range] {
		return invalid("range", "must be last_3, last_6, last_12, last_24, all or since")
	}
	if st.Range == RangeSince {
		if st.SinceDate == nil {
			return invalid("since_date", "is required when range is since")
		}
		if err := checkDate(*st.SinceDate, "since_date"); err != nil {
			return err
		}
	} else if st.SinceDate != nil {
		return invalid("since_date", "is only allowed when range is since")
	}
	return nil
}

// checkSavedTrendRefs returns a validation error when st names a merchant or category that isn't
// one of userID's. q is the database or a transaction.
func checkSavedTrendRefs(ctx context.Context, q querier, userID int64, st SavedTrend) error {
	if st.MerchantID != nil {
		var ok bool
		if err := q.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM merchants WHERE id = ? AND user_id = ?)`, *st.MerchantID, userID).Scan(&ok); err != nil {
			return err
		}
		if !ok {
			return invalid("merchant_id", "must be one of your merchants")
		}
	}
	if st.CategoryID != nil {
		return checkCategory(ctx, q, userID, *st.CategoryID)
	}
	return nil
}

// getSavedTrend returns userID's saved trend id, read through q, or ErrNotFound.
func getSavedTrend(ctx context.Context, q querier, userID, id int64) (SavedTrend, error) {
	st, err := scanSavedTrend(q.QueryRowContext(ctx,
		`SELECT `+savedTrendCols+` FROM saved_trends WHERE id = ? AND user_id = ?`, id, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return SavedTrend{}, ErrNotFound
	}
	return st, err
}

// scanSavedTrend reads the current row of r, a *sql.Row or *sql.Rows whose Scan reads
// savedTrendCols.
func scanSavedTrend(r interface{ Scan(...any) error }) (SavedTrend, error) {
	var st SavedTrend
	var created, updated string
	if err := r.Scan(&st.ID, &st.Name, &st.MatchType, &st.MerchantID, &st.CategoryID, &st.MatchText,
		&st.SplitByCategory, &st.Range, &st.SinceDate, &st.Measure, &st.SortOrder, &created, &updated); err != nil {
		return SavedTrend{}, err
	}
	var err error
	if st.CreatedAt, err = parseTS(created); err != nil {
		return SavedTrend{}, err
	}
	if st.UpdatedAt, err = parseTS(updated); err != nil {
		return SavedTrend{}, err
	}
	return st, nil
}

// CategorySeries is one category's monthly totals for a year and the one before.
type CategorySeries struct {
	CategoryID    *int64 // nil for the "all spending" series
	Name          string
	Color         *string
	IsSaving      bool
	ThisYearCents [12]int64 // index 0 is January of the year
	LastYearCents [12]int64 // index 0 is January of year-1
}

// CategoryTrends is the by-category view's data.
type CategoryTrends struct {
	Year        int
	AllSpending CategorySeries
	Categories  []CategorySeries // every category, in sort order
}

// ByCategory returns monthly totals for year and year-1 for every category
// plus an "all spending" series (Saving included). Refunds are netted into the
// month of their own date. Zero-filled; clients derive changes and colours. userID is whose
// spending to total, and labelID, when set, counts only that label's entries. A year outside 2000
// to 2100 is a validation error.
func (t Trends) ByCategory(ctx context.Context, userID int64, year int, labelID *int64) (CategoryTrends, error) {
	if err := checkYear(year); err != nil {
		return CategoryTrends{}, err
	}
	cats, err := listCategories(ctx, t.DB, userID)
	if err != nil {
		return CategoryTrends{}, err
	}
	out := CategoryTrends{
		Year:        year,
		AllSpending: CategorySeries{Name: "All spending"},
		Categories:  make([]CategorySeries, len(cats)),
	}
	index := make(map[int64]int, len(cats))
	for i, c := range cats {
		out.Categories[i] = CategorySeries{CategoryID: ptrTo(c.ID), Name: c.Name, Color: c.Color, IsSaving: c.IsSaving}
		index[c.ID] = i
	}

	query := `SELECT category_id, CAST(substr(year_month, 1, 4) AS INTEGER),
		       CAST(substr(year_month, 6, 2) AS INTEGER), total_cents
		  FROM v_monthly_category_spend
		 WHERE user_id = ? AND CAST(substr(year_month, 1, 4) AS INTEGER) IN (?, ?)`
	args := []any{userID, year, year - 1}
	if labelID != nil {
		query = `SELECT category_id, CAST(substr(occurred_on, 1, 4) AS INTEGER) AS y,
			       CAST(substr(occurred_on, 6, 2) AS INTEGER), SUM(amount_cents)
			  FROM labelled_expenses
			 WHERE user_id = ? AND CAST(substr(occurred_on, 1, 4) AS INTEGER) IN (?, ?) AND label_id = ?
			 GROUP BY 1, 2, 3`
		args = append(args, *labelID)
	}
	rows, err := t.DB.QueryContext(ctx, query, args...)
	if err != nil {
		return CategoryTrends{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var catID int64
		var y, m int
		var total int64
		if err := rows.Scan(&catID, &y, &m, &total); err != nil {
			return CategoryTrends{}, err
		}
		i, ok := index[catID]
		if !ok || m < 1 || m > 12 {
			continue
		}
		if y == year {
			out.Categories[i].ThisYearCents[m-1] += total
			out.AllSpending.ThisYearCents[m-1] += total
		} else {
			out.Categories[i].LastYearCents[m-1] += total
			out.AllSpending.LastYearCents[m-1] += total
		}
	}
	return out, rows.Err()
}

// ptrTo returns a pointer to a copy of v.
func ptrTo[T any](v T) *T { return &v }
