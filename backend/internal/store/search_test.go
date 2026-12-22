package store

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// searchFixture has user A with five expenses (one a refund) and two income
// entries, and user B with one expense that would match "shop".
type searchFixture struct {
	*monthFixture
	e1, e2, e3, e4, e6 Expense
	i1, i2             IncomeEntry
	eB                 Expense
}

// newSearchFixture returns a month fixture with user a's entries e1 to e6, i1 and i2 across 2024
// and 2025, and user b's one expense, eB.
func newSearchFixture(t *testing.T) *searchFixture {
	t.Helper()
	f := &searchFixture{monthFixture: newMonthFixture(t)}
	// mk creates a confirmed expense of cents for user, with cat naming the category.
	mk := func(user int64, date string, cents int64, cat, merchant string, note *string) Expense {
		x, err := f.x.Create(context.Background(), user, NewExpense{
			Date: date, AmountCents: cents, CategoryID: f.byName(user, cat).ID, MerchantName: merchant,
			Note: note, Confirmed: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		return x
	}
	// inc creates a confirmed income entry for user a from "Other", with generic figures.
	inc := func(date string, note *string) IncomeEntry {
		e, err := f.inc.Create(context.Background(), f.a, NewIncomeEntry{
			SourceID: f.src(f.a, "Other").ID, Date: date, GrossCents: 10000, GrossTaxableCents: 9000,
			NetCents: 7000, Note: note, Confirmed: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		return e
	}
	f.e1 = mk(f.a, "2024-03-05", 1250, "Food", "Shop", sp("Lunch with Bob"))
	f.e2 = mk(f.a, "2024-03-10", 500, "Housing", "Corner Store", sp("100%_off"))
	f.e3 = mk(f.a, "2025-03-02", -300, "Food", "Shop", nil)
	f.e4 = mk(f.a, "2025-07-15", 2000, "Food", "Cafe", nil)
	f.e6 = mk(f.a, "2025-03-31", 100, "Food", "Cafe", nil)
	f.i1 = inc("2024-03-31", sp("bonus"))
	f.i2 = inc("2025-03-31", nil)
	f.eB = mk(f.b, "2024-03-05", 777, "Food", "Shop", nil)
	return f
}

// run searches as user with flt and returns that page, failing the test on an error.
func (f *searchFixture) run(user int64, flt SearchFilter, page Page) SearchResult {
	f.t.Helper()
	res, err := Search{DB: f.db}.Run(context.Background(), user, flt, page)
	if err != nil {
		f.t.Fatal(err)
	}
	return res
}

func TestSearchFilters(t *testing.T) {
	f := newSearchFixture(t)
	food, other := f.byName(f.a, "Food").ID, f.src(f.a, "Other").ID
	n := func(v int64) *int64 { return &v }
	cases := []struct {
		name         string
		flt          SearchFilter
		wantItems    []int64 // ids in result order, expenses as positive and income as negative ids
		wantExpenses int64
		wantIncome   int64
	}{
		{"everything", SearchFilter{}, []int64{f.e4.ID, f.e6.ID, -f.i2.ID, f.e3.ID, -f.i1.ID, f.e2.ID, f.e1.ID}, 5, 2},
		{"merchant name, any case", SearchFilter{Q: "SHOP"}, []int64{f.e3.ID, f.e1.ID}, 2, 0},
		{"expense note", SearchFilter{Q: "bob"}, []int64{f.e1.ID}, 1, 0},
		{"percent is literal", SearchFilter{Q: "%"}, []int64{f.e2.ID}, 1, 0},
		{"underscore is literal", SearchFilter{Q: "_"}, []int64{f.e2.ID}, 1, 0},
		{"income source name", SearchFilter{Q: "other"}, []int64{-f.i2.ID, -f.i1.ID}, 0, 2},
		{"income note", SearchFilter{Q: "bonus"}, []int64{-f.i1.ID}, 0, 1},
		{"no match", SearchFilter{Q: "zzz"}, nil, 0, 0},
		{"income only keeps both counts", SearchFilter{Kind: KindIncome}, []int64{-f.i2.ID, -f.i1.ID}, 5, 2},
		{"expenses only keeps both counts", SearchFilter{Kind: KindExpense}, []int64{f.e4.ID, f.e6.ID, f.e3.ID, f.e2.ID, f.e1.ID}, 5, 2},
		{"year", SearchFilter{Year: 2024}, []int64{-f.i1.ID, f.e2.ID, f.e1.ID}, 2, 1},
		{"month of any year", SearchFilter{Month: 3}, []int64{f.e6.ID, -f.i2.ID, f.e3.ID, -f.i1.ID, f.e2.ID, f.e1.ID}, 4, 2},
		{"year and month", SearchFilter{Year: 2025, Month: 3}, []int64{f.e6.ID, -f.i2.ID, f.e3.ID}, 2, 1},
		{"category excludes income", SearchFilter{CategoryID: &food}, []int64{f.e4.ID, f.e6.ID, f.e3.ID, f.e1.ID}, 4, 0},
		{"source excludes expenses", SearchFilter{SourceID: &other}, []int64{-f.i2.ID, -f.i1.ID}, 0, 2},
		{"category and source", SearchFilter{CategoryID: &food, SourceID: &other}, []int64{f.e4.ID, f.e6.ID, -f.i2.ID, f.e3.ID, -f.i1.ID, f.e1.ID}, 4, 2},
		{"amount range", SearchFilter{MinAmount: n(1000), MaxAmount: n(2000)}, []int64{f.e4.ID, f.e1.ID}, 2, 0},
		{"refund by absolute value", SearchFilter{MinAmount: n(300), MaxAmount: n(300)}, []int64{f.e3.ID}, 1, 0},
		{"income amount is net", SearchFilter{MinAmount: n(7000), MaxAmount: n(7000)}, []int64{-f.i2.ID, -f.i1.ID}, 0, 2},
		{"refunds only", SearchFilter{RefundsOnly: true}, []int64{f.e3.ID}, 1, 0},
		{"combined", SearchFilter{Q: "shop", Year: 2025}, []int64{f.e3.ID}, 1, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res := f.run(f.a, c.flt, Page{})
			var got []int64
			for _, e := range res.Items {
				if e.Kind == KindIncome {
					got = append(got, -e.ID)
				} else {
					got = append(got, e.ID)
				}
			}
			if len(got) != len(c.wantItems) {
				t.Fatalf("items = %v, want %v", got, c.wantItems)
			}
			for i := range got {
				if got[i] != c.wantItems[i] {
					t.Fatalf("items = %v, want %v", got, c.wantItems)
				}
			}
			if res.Counts.Expenses != c.wantExpenses || res.Counts.Income != c.wantIncome ||
				res.Counts.Total != c.wantExpenses+c.wantIncome {
				t.Fatalf("counts = %+v, want %d/%d", res.Counts, c.wantExpenses, c.wantIncome)
			}
		})
	}
}

func TestSearchMerchantsGroup(t *testing.T) {
	f := newSearchFixture(t)
	res := f.run(f.a, SearchFilter{Q: "sh"}, Page{})
	if len(res.Merchants) != 1 || res.Merchants[0].Name != "Shop" || res.Merchants[0].Entries != 2 ||
		res.Merchants[0].TotalCents != 950 {
		t.Fatalf("merchants = %+v", res.Merchants)
	}
	// Other filters narrow the group's numbers; the text match does not.
	res = f.run(f.a, SearchFilter{Q: "sh", Year: 2024}, Page{})
	if len(res.Merchants) != 1 || res.Merchants[0].Entries != 1 || res.Merchants[0].TotalCents != 1250 {
		t.Fatalf("merchants (2024) = %+v", res.Merchants)
	}
	// A stored merchant with no expenses under the filters is still listed.
	res = f.run(f.a, SearchFilter{Q: "cafe", Year: 2024}, Page{})
	if len(res.Merchants) != 1 || res.Merchants[0].Entries != 0 {
		t.Fatalf("merchants (no entries) = %+v", res.Merchants)
	}
	if res = f.run(f.a, SearchFilter{}, Page{}); len(res.Merchants) != 0 {
		t.Fatalf("empty query merchants = %+v", res.Merchants)
	}
}

func TestSearchPaging(t *testing.T) {
	f := newSearchFixture(t)
	var seen []string
	cursor := ""
	for pages := 0; pages < 10; pages++ {
		res := f.run(f.a, SearchFilter{}, Page{Limit: 3, Cursor: cursor})
		if res.Counts.Total != 7 {
			t.Fatalf("counts = %+v", res.Counts)
		}
		for _, e := range res.Items {
			seen = append(seen, e.Date+e.Kind)
		}
		if res.NextCursor == "" {
			break
		}
		cursor = res.NextCursor
	}
	want := []string{"2025-07-15expense", "2025-03-31expense", "2025-03-31income", "2025-03-02expense",
		"2024-03-31income", "2024-03-10expense", "2024-03-05expense"}
	if len(seen) != len(want) {
		t.Fatalf("seen = %v", seen)
	}
	for i := range want {
		if seen[i] != want[i] {
			t.Fatalf("seen = %v, want %v", seen, want)
		}
	}
}

func TestSearchTenancyAndValidation(t *testing.T) {
	f := newSearchFixture(t)
	res := f.run(f.b, SearchFilter{Q: "shop"}, Page{})
	if len(res.Items) != 1 || res.Items[0].ID != f.eB.ID || res.Counts.Total != 1 || res.Merchants[0].Entries != 1 {
		t.Fatalf("B's results = %+v", res)
	}
	for _, c := range []SearchFilter{{Kind: "x"}, {Year: 1}, {Month: 13}, {MinAmount: ip(5), MaxAmount: ip(1)}, {MinAmount: ip(-1)}} {
		_, err := Search{DB: f.db}.Run(context.Background(), f.a, c, Page{})
		var ve *ValidationError
		if !errors.As(err, &ve) {
			t.Fatalf("filter %+v: err = %v", c, err)
		}
	}
	if _, err := (Search{DB: f.db}).Run(context.Background(), f.a, SearchFilter{}, Page{Cursor: "x!"}); err == nil {
		t.Fatal("bad cursor accepted")
	}
}

func TestSearchSort(t *testing.T) {
	f := newSearchFixture(t)
	key := func(e SearchEntry) string {
		for name, id := range map[string]int64{"e1": f.e1.ID, "e2": f.e2.ID, "e3": f.e3.ID, "e4": f.e4.ID, "e6": f.e6.ID} {
			if e.Kind == KindExpense && e.ID == id {
				return name
			}
		}
		if e.ID == f.i1.ID {
			return "i1"
		}
		return "i2"
	}
	cases := []struct {
		sort, order string
		want        []string
	}{
		{"amount", "", []string{"i2", "i1", "e4", "e1", "e2", "e6", "e3"}},
		{"amount", "asc", []string{"e3", "e6", "e2", "e1", "e4", "i2", "i1"}},
		{"note", "", []string{"e2", "i1", "e1", "e4", "e6", "i2", "e3"}},
		{"note", "desc", []string{"e1", "i1", "e2", "e4", "e6", "i2", "e3"}},
		{"category", "", []string{"e4", "e6", "e3", "e1", "e2", "i2", "i1"}},
		{"category", "desc", []string{"e2", "e4", "e6", "e3", "e1", "i2", "i1"}},
		{"name", "", []string{"e4", "e6", "e2", "i2", "i1", "e3", "e1"}},
		{"name", "desc", []string{"e3", "e1", "i2", "i1", "e2", "e4", "e6"}},
		{"date", "asc", []string{"e1", "e2", "i1", "e3", "e6", "i2", "e4"}},
		{"date", "", []string{"e4", "e6", "i2", "e3", "i1", "e2", "e1"}},
	}
	for _, c := range cases {
		var got []string
		cursor := ""
		for pages := 0; pages < 10; pages++ { // pages of 2, so paging keeps the order
			res := f.run(f.a, SearchFilter{Sort: c.sort, Order: c.order}, Page{Limit: 2, Cursor: cursor})
			for _, e := range res.Items {
				got = append(got, key(e))
			}
			if cursor = res.NextCursor; cursor == "" {
				break
			}
		}
		if strings.Join(got, ",") != strings.Join(c.want, ",") {
			t.Errorf("sort %s %s = %v, want %v", c.sort, c.order, got, c.want)
		}
	}
	for _, c := range []SearchFilter{{Sort: "merchant"}, {Order: "up"}} {
		var ve *ValidationError
		if _, err := (Search{DB: f.db}).Run(context.Background(), f.a, c, Page{}); !errors.As(err, &ve) {
			t.Fatalf("filter %+v: err = %v", c, err)
		}
	}
}
