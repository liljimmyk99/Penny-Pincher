package store

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// #403: a narrowing category, split by category and a time range.
func TestSavedTrendFilters(t *testing.T) {
	f := newTrendFixture(t)
	ctx := context.Background()
	f.spend(f.a, "2026-01-05", 100, "Food", "Wawa", "")
	f.spend(f.b, "2026-01-05", 100, "Food", "Wawa", "")
	wawa, food := f.merchantID(f.a, "Wawa"), f.byName(f.a, "Food").ID
	bFood := f.byName(f.b, "Food").ID
	txt, since, bad := "gas", "2025-03-01", "2025-02-30"

	narrowed, err := f.st.Create(ctx, f.a, NewSavedTrend{Name: "Wawa food", MatchType: "merchant", MerchantID: &wawa,
		CategoryID: &food, Range: RangeSince, SinceDate: &since, Measure: "amount"})
	if err != nil || *narrowed.CategoryID != food || narrowed.Range != "since" || *narrowed.SinceDate != since || narrowed.SplitByCategory {
		t.Fatalf("narrowed = %+v, %v", narrowed, err)
	}
	split, err := f.st.Create(ctx, f.a, NewSavedTrend{Name: "Wawa", MatchType: "merchant", MerchantID: &wawa,
		SplitByCategory: true, Measure: "amount"})
	if err != nil || !split.SplitByCategory || split.Range != DefaultRange || split.SinceDate != nil || split.CategoryID != nil {
		t.Fatalf("split = %+v, %v", split, err)
	}
	if n, err := f.st.Create(ctx, f.a, NewSavedTrend{Name: "Gas notes", MatchType: "note", MatchText: &txt,
		CategoryID: &food, Range: "all", Measure: "count"}); err != nil || *n.CategoryID != food || n.Range != "all" {
		t.Fatalf("narrowed note = %+v, %v", n, err)
	}

	for name, in := range map[string]NewSavedTrend{
		"split with category":  {MatchType: "merchant", MerchantID: &wawa, CategoryID: &food, SplitByCategory: true},
		"split category trend": {MatchType: "category", CategoryID: &food, SplitByCategory: true},
		"bad range":            {MatchType: "merchant", MerchantID: &wawa, Range: "last_7"},
		"since without date":   {MatchType: "merchant", MerchantID: &wawa, Range: RangeSince},
		"date without since":   {MatchType: "merchant", MerchantID: &wawa, Range: "last_3", SinceDate: &since},
		"date default range":   {MatchType: "merchant", MerchantID: &wawa, SinceDate: &since},
		"bad date":             {MatchType: "merchant", MerchantID: &wawa, Range: RangeSince, SinceDate: &bad},
		"foreign narrowing":    {MatchType: "merchant", MerchantID: &wawa, CategoryID: &bFood},
	} {
		in.Name, in.Measure = "x", "amount"
		var ve *ValidationError
		if _, err := f.st.Create(ctx, f.a, in); !errors.As(err, &ve) {
			t.Errorf("%s: err = %v", name, err)
		}
	}

	// Leaving since clears the date; a date alone needs a stored since.
	r := "last_6"
	u, err := f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{Range: &r})
	if err != nil || u.Range != "last_6" || u.SinceDate != nil || *u.CategoryID != food {
		t.Fatalf("range change = %+v, %v", u, err)
	}
	if _, err := f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{SetSince: true, SinceDate: &since}); err == nil {
		t.Error("since_date without range since accepted")
	}
	r = RangeSince
	if _, err := f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{Range: &r}); err == nil {
		t.Error("range since without a date accepted")
	}
	if u, err = f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{Range: &r, SetSince: true, SinceDate: &since}); err != nil || *u.SinceDate != since {
		t.Fatalf("back to since = %+v, %v", u, err)
	}
	later := "2026-01-01"
	if u, err = f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{SetSince: true, SinceDate: &later}); err != nil || *u.SinceDate != later {
		t.Fatalf("since_date alone = %+v, %v", u, err)
	}
	// Split and a narrowing category exclude each other in either order.
	if _, err := f.st.Update(ctx, f.a, split.ID, SavedTrendPatch{SetCategory: true, CategoryID: &food}); err == nil {
		t.Error("narrowing a split trend accepted")
	}
	yes, no := true, false
	if _, err := f.st.Update(ctx, f.a, narrowed.ID, SavedTrendPatch{SplitByCategory: &yes}); err == nil {
		t.Error("splitting a narrowed trend accepted")
	}
	if u, err = f.st.Update(ctx, f.a, split.ID, SavedTrendPatch{SplitByCategory: &no, SetCategory: true, CategoryID: &food}); err != nil ||
		u.SplitByCategory || *u.CategoryID != food {
		t.Fatalf("split to narrowed = %+v, %v", u, err)
	}
	// Another user can't narrow with A's category.
	if _, err := f.st.Update(ctx, f.b, split.ID, SavedTrendPatch{SplitByCategory: &no}); !errors.Is(err, ErrNotFound) {
		t.Errorf("other user's update = %v", err)
	}
}

func TestCustomTrendSplitAndLastDate(t *testing.T) {
	f := newTrendFixture(t)
	ctx := context.Background()
	food, transport := f.byName(f.a, "Food").ID, f.byName(f.a, "Transportation").ID

	f.spend(f.a, "2026-01-05", 4000, "Transportation", "Wawa", "")
	f.spend(f.a, "2026-01-07", 500, "Food", "Wawa", "")
	orig := f.spend(f.a, "2026-03-02", 300, "Food", "Wawa", "")
	f.spend(f.a, "2026-05-20", 4500, "Transportation", "Wawa", "") // after the range: only last_date sees it
	if _, err := f.x.Create(ctx, f.a, NewExpense{Date: "2026-06-01", AmountCents: -100, CategoryID: food,
		MerchantName: "Wawa", RefundedExpenseID: &orig.ID, Confirmed: true}); err != nil {
		t.Fatal(err)
	}
	f.spend(f.b, "2026-07-01", 99999, "Food", "Wawa", "") // another user's data never leaks in
	wawa := f.merchantID(f.a, "Wawa")

	tr, err := f.tr.Custom(ctx, f.a, TrendFilter{MerchantID: &wawa, From: "2026-01-01", To: "2026-03-31", SplitByCategory: true})
	if err != nil {
		t.Fatal(err)
	}
	if b := bucketsOf(tr); b["2026-01"] != (TrendBucket{"2026-01", 4500, 2}) || b["2026-02"] != (TrendBucket{"2026-02", 0, 0}) ||
		b["2026-03"] != (TrendBucket{"2026-03", 300, 1}) {
		t.Errorf("total buckets = %+v", tr.Buckets)
	}
	if len(tr.Series) != 2 || tr.Series[0].CategoryID != transport || tr.Series[0].TotalCents != 4000 || tr.Series[0].Count != 1 ||
		tr.Series[1].CategoryID != food || tr.Series[1].TotalCents != 800 || tr.Series[1].Count != 2 {
		t.Fatalf("series = %+v", tr.Series)
	}
	want := []TrendBucket{{"2026-01", 500, 1}, {"2026-02", 0, 0}, {"2026-03", 300, 1}}
	for i, b := range tr.Series[1].Buckets {
		if b != want[i] {
			t.Errorf("food bucket %d = %+v", i, b)
		}
	}
	if len(tr.Series[0].Buckets) != 3 || tr.Series[0].Buckets[1] != (TrendBucket{"2026-02", 0, 0}) {
		t.Errorf("transport buckets = %+v", tr.Series[0].Buckets)
	}
	// last_date ignores the range and the later refund.
	if tr.LastDate == nil || *tr.LastDate != "2026-05-20" {
		t.Errorf("last_date = %v", tr.LastDate)
	}

	// Without a split there is no series; a narrowing category narrows last_date too.
	tr, _ = f.tr.Custom(ctx, f.a, TrendFilter{MerchantID: &wawa, CategoryID: &food, From: "2026-01-01", To: "2026-03-31"})
	if tr.Series != nil || tr.LastDate == nil || *tr.LastDate != "2026-03-02" {
		t.Errorf("narrowed = %+v", tr)
	}
	// Equal totals fall back to category sort order.
	f.spend(f.a, "2026-09-01", 100, "Food", "Wawa", "")
	f.spend(f.a, "2026-09-02", 100, "Transportation", "Wawa", "")
	first := food
	if f.byName(f.a, "Transportation").SortOrder < f.byName(f.a, "Food").SortOrder {
		first = transport
	}
	tr, _ = f.tr.Custom(ctx, f.a, TrendFilter{MerchantID: &wawa, From: "2026-09-01", To: "2026-09-30", SplitByCategory: true})
	if len(tr.Series) != 2 || tr.Series[0].CategoryID != first {
		t.Errorf("tie series = %+v", tr.Series)
	}
	// Nothing ever matched: no last_date. B's Wawa is only B's.
	tr, _ = f.tr.Custom(ctx, f.a, TrendFilter{Text: "nothing", From: "2026-01-01", To: "2026-01-31", SplitByCategory: true})
	if tr.LastDate != nil || len(tr.Series) != 0 {
		t.Errorf("no match = %+v", tr)
	}
	tr, _ = f.tr.Custom(ctx, f.b, TrendFilter{MerchantID: &wawa, From: "2026-01-01", To: "2026-12-31", SplitByCategory: true})
	if tr.LastDate != nil || len(tr.Series) != 0 {
		t.Errorf("B with A's merchant = %+v", tr)
	}
}

// Deleting a category removes trends narrowed by it, and Undo brings them back
// as they were, except one whose merchant has been deleted since.
func TestCategoryDeleteRestoresNarrowedTrends(t *testing.T) {
	f := newTrendFixture(t)
	ctx := context.Background()
	c := Categories{DB: f.db}
	f.spend(f.a, "2026-01-05", 4000, "Transportation", "Wawa", "")
	f.spend(f.b, "2026-01-05", 4000, "Transportation", "Wawa", "")
	wawa, transport := f.merchantID(f.a, "Wawa"), f.byName(f.a, "Transportation").ID
	f.exec(`INSERT INTO merchants (user_id, name) VALUES (?, 'Unused')`, f.a)
	unused := f.merchantID(f.a, "Unused")
	since, txt := "2025-03-01", "fuel"

	kept, err := f.st.Create(ctx, f.a, NewSavedTrend{Name: "Wawa gas", MatchType: "merchant", MerchantID: &wawa,
		CategoryID: &transport, Range: RangeSince, SinceDate: &since, Measure: "count"})
	if err != nil {
		t.Fatal(err)
	}
	for _, in := range []NewSavedTrend{
		{Name: "Fuel", MatchType: "note", MatchText: &txt, CategoryID: &transport, Range: "last_24", Measure: "amount"},
		{Name: "Gone", MatchType: "merchant", MerchantID: &unused, CategoryID: &transport, Measure: "amount"},
		{Name: "Wawa all", MatchType: "merchant", MerchantID: &wawa, SplitByCategory: true, Measure: "amount"},
	} {
		if _, err := f.st.Create(ctx, f.a, in); err != nil {
			t.Fatal(err)
		}
	}
	bWawa := f.merchantID(f.b, "Wawa")
	bTransport := f.byName(f.b, "Transportation").ID
	if _, err := f.st.Create(ctx, f.b, NewSavedTrend{Name: "Wawa gas", MatchType: "merchant", MerchantID: &bWawa,
		CategoryID: &bTransport, Measure: "amount"}); err != nil {
		t.Fatal(err)
	}

	if err := c.Delete(ctx, f.a, transport); err != nil {
		t.Fatal(err)
	}
	if l, _ := f.st.List(ctx, f.a); len(l) != 1 || l[0].Name != "Wawa all" {
		t.Fatalf("after delete = %+v", l)
	}
	if l, _ := f.st.List(ctx, f.b); len(l) != 1 {
		t.Fatalf("B's trends = %+v", l)
	}
	f.exec(`DELETE FROM merchants WHERE id = ?`, unused)

	got, err := c.Restore(ctx, f.a, transport)
	if err != nil {
		t.Fatal(err)
	}
	l, _ := f.st.List(ctx, f.a)
	byName := map[string]SavedTrend{}
	for _, st := range l {
		byName[st.Name] = st
	}
	if len(l) != 3 || byName["Gone"].ID != 0 {
		t.Fatalf("restored = %+v", l)
	}
	w := byName["Wawa gas"]
	if w.MatchType != "merchant" || *w.MerchantID != wawa || *w.CategoryID != got.ID || w.Range != "since" ||
		*w.SinceDate != since || w.Measure != "count" || w.SortOrder != kept.SortOrder || !w.CreatedAt.Equal(kept.CreatedAt) {
		t.Errorf("restored merchant trend = %+v, was %+v", w, kept)
	}
	if n := byName["Fuel"]; n.MatchType != "note" || *n.MatchText != "fuel" || *n.CategoryID != got.ID || n.Range != "last_24" {
		t.Errorf("restored note trend = %+v", n)
	}
}

// An undo record written before #403 has category trends without match_type
// or range; they restore as category trends over the default range.
func TestCategoryRestoreOldTrendRecord(t *testing.T) {
	f := newTrendFixture(t)
	ctx := context.Background()
	c := Categories{DB: f.db}
	food := f.byName(f.a, "Food").ID
	if _, err := f.st.Create(ctx, f.a, NewSavedTrend{Name: "Eating", MatchType: "category", CategoryID: &food, Measure: "amount"}); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete(ctx, f.a, food); err != nil {
		t.Fatal(err)
	}
	f.exec(`UPDATE undo_records SET payload = json_remove(payload, '$.trends[0].match_type', '$.trends[0].range') WHERE user_id = ?`, f.a)
	got, err := c.Restore(ctx, f.a, food)
	if err != nil {
		t.Fatal(err)
	}
	if l, _ := f.st.List(ctx, f.a); len(l) != 1 || l[0].MatchType != "category" || *l[0].CategoryID != got.ID || l[0].Range != DefaultRange {
		t.Errorf("restored = %+v", l)
	}
}

// 0016 rebuilds saved_trends: existing rows keep their values and get the defaults.
func TestMigrate0016SavedTrendFilters(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrations.FS, "00*.sql")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	for _, n := range names {
		if n >= "0016" {
			continue
		}
		b, err := migrations.FS.ReadFile(n)
		if err != nil {
			t.Fatal(err)
		}
		old[n] = &fstest.MapFile{Data: b}
	}
	if err := migrate(ctx, db, old); err != nil {
		t.Fatal(err)
	}
	uid, err := AddUser(ctx, db, NewUser{Username: "old", PasswordHash: "!", Role: RoleMember})
	if err != nil {
		t.Fatal(err)
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO merchants (user_id, name) VALUES (?, 'Cafe')`, uid)
	exec(`INSERT INTO saved_trends (user_id, name, match_type, merchant_id, measure, sort_order, created_at)
		SELECT ?, 'M', 'merchant', id, 'count', 10, '2026-01-01T00:00:00.000Z' FROM merchants WHERE user_id = ?`, uid, uid)
	exec(`INSERT INTO saved_trends (user_id, name, match_type, category_id, measure, sort_order)
		SELECT ?, 'C', 'category', id, 'amount', 20 FROM categories WHERE user_id = ? AND is_protected = 1`, uid, uid)
	exec(`INSERT INTO saved_trends (user_id, name, match_type, match_text, measure, sort_order) VALUES (?, 'N', 'note', 'tea', 'amount', 30)`, uid)

	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	l, err := (SavedTrends{DB: db}).List(ctx, uid)
	if err != nil || len(l) != 3 {
		t.Fatalf("list = %+v, %v", l, err)
	}
	for _, st := range l {
		if st.SplitByCategory || st.Range != DefaultRange || st.SinceDate != nil {
			t.Errorf("%s defaults = %+v", st.Name, st)
		}
	}
	if l[0].Name != "M" || l[0].MerchantID == nil || l[0].Measure != "count" || !l[0].CreatedAt.Equal(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)) ||
		l[1].CategoryID == nil || *l[2].MatchText != "tea" {
		t.Errorf("rows = %+v", l)
	}
	// The new CHECKs are the safety net.
	for name, q := range map[string]string{
		"split category": `UPDATE saved_trends SET split_by_category = 1 WHERE name = 'C'`,
		"since no date":  `UPDATE saved_trends SET range_kind = 'since' WHERE name = 'N'`,
		"date no since":  `UPDATE saved_trends SET since_date = '2026-01-01' WHERE name = 'N'`,
		"bad date":       `UPDATE saved_trends SET range_kind = 'since', since_date = '2026-02-30' WHERE name = 'N'`,
	} {
		if _, err := db.Exec(q); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
	// Deleting the narrowing category cascades.
	exec(`UPDATE saved_trends SET category_id = (SELECT id FROM categories WHERE user_id = ? AND name = 'Food') WHERE name = 'N'`, uid)
	exec(`DELETE FROM categories WHERE user_id = ? AND name = 'Food'`, uid)
	var n int
	if err := db.QueryRow(`SELECT count(*) FROM saved_trends WHERE user_id = ?`, uid).Scan(&n); err != nil || n != 2 {
		t.Errorf("after category delete: %d, %v", n, err)
	}
}
