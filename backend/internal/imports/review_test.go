package imports

import (
	"reflect"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

func TestMatchMerchant(t *testing.T) {
	stored := []string{"Chick-fil-A", "Cafe Nero", "Corner Shop", "Corner Shoppe", "Target", "Café"}
	for _, in := range []string{"Chick fil a", "Chickfila", "Chik-fil-a", "CHICK-FIL-A."} {
		kind, similar := MatchMerchant(in, stored)
		want := MatchSimilar
		if in == "CHICK-FIL-A." {
			want = MatchSimilar // punctuation and case only
		}
		if kind != want || len(similar) == 0 || similar[0] != "Chick-fil-A" {
			t.Errorf("%q -> %s %v", in, kind, similar)
		}
	}
	if kind, _ := MatchMerchant("chick-fil-a", stored); kind != MatchExact {
		t.Errorf("exact (case-insensitive) = %s", kind)
	}
	if kind, s := MatchMerchant("Corner Shop", stored); kind != MatchExact || len(s) != 0 {
		t.Errorf("exact = %s %v", kind, s)
	}
	if kind, s := MatchMerchant("Corner Shp", stored); kind != MatchSimilar || !reflect.DeepEqual(s, []string{"Corner Shop"}) {
		t.Errorf("closest first = %s %v", kind, s)
	}
	for _, in := range []string{"Zebra Books", "Tar", "", "  ", "!!!"} {
		if kind, s := MatchMerchant(in, stored); kind != MatchNew || s == nil || len(s) != 0 {
			t.Errorf("%q -> %s %#v, want new with an empty list", in, kind, s)
		}
	}
	if kind, _ := MatchMerchant("Target", nil); kind != MatchNew {
		t.Errorf("no stored merchants = %s", kind)
	}
	// At most three suggestions.
	many := []string{"Shop A", "Shop B", "Shop C", "Shop D"}
	if _, s := MatchMerchant("Shop", many); len(s) != 3 {
		t.Errorf("suggestions = %v", s)
	}
}

func TestFormatCentsRoundTrips(t *testing.T) {
	for _, c := range []int64{0, 5, 100, 1250, -5, -1205, 99999999999} {
		got, code := ParseCents(FormatCents(c))
		if code != "" || got != c {
			t.Errorf("%d -> %q -> %d (%s)", c, FormatCents(c), got, code)
		}
	}
}

func TestRevalidatorUsesTheUploadRules(t *testing.T) {
	rv := NewRevalidator(Lookups{Categories: []string{"Food"}, Sources: []string{"Other"}})
	row, issues := rv.Check(store.SheetExpenses, []string{" 2020-02-03 ", "food", "Shop", "12.50"})
	if !row.Ready || len(issues) != 0 || *row.Category != "Food" || *row.Amount != 1250 || row.Note != nil {
		t.Fatalf("row = %+v issues = %v", row, issues)
	}
	if *row.Cells != `["2020-02-03","Food","Shop","12.50",""]` && *row.Cells != `["2020-02-03","food","Shop","12.50",""]` {
		t.Fatalf("cells = %s", *row.Cells)
	}
	row, issues = rv.Check(store.SheetExpenses, []string{"2020-02-30", "Nope", "", "0"})
	if row.Ready || len(issues) != 4 || issues[0].Sheet != store.SheetExpenses {
		t.Fatalf("row = %+v issues = %v", row, issues)
	}
	row, issues = rv.Check(store.SheetIncome, []string{"2020-01-01", "Other", "100", "90", "120"})
	if row.Ready || len(issues) != 1 || issues[0].Code != CodeNetExceedsGross {
		t.Fatalf("income = %+v issues = %v", row, issues)
	}
}
