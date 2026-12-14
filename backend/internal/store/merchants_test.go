package store

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestMerchantsAutocomplete(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	for _, name := range []string{"Corner Cafe", "corn market", "Bakery", "100% Juice", "A_B Store", "AxB Store"} {
		f.add(f.a, f.in(f.a, "2026-03-01", 100, name))
	}
	f.add(f.b, f.in(f.b, "2026-03-01", 100, "Corner Shop")) // B's, never shown to A

	names := func(prefix string, page Page) (string, string) {
		t.Helper()
		out, next, err := f.m.List(ctx, f.a, ListOptions{Query: prefix}, page)
		if err != nil {
			t.Fatal(err)
		}
		var n []string
		for _, m := range out {
			n = append(n, m.Name)
		}
		return strings.Join(n, ","), next
	}
	for prefix, want := range map[string]string{
		"":      "100% Juice,A_B Store,AxB Store,Bakery,corn market,Corner Cafe",
		"CORN":  "corn market,Corner Cafe",
		"corne": "Corner Cafe",
		"100%":  "100% Juice", // wildcards match literally
		"%":     "",
		"A_":    "A_B Store",
		"zzz":   "",
	} {
		if got, next := names(prefix, Page{}); got != want || next != "" {
			t.Errorf("q=%q: %s (next %q), want %s", prefix, got, next, want)
		}
	}

	// Pages follow the same order.
	var got []string
	page := Page{Limit: 4}
	for {
		n, next := names("", page)
		got = append(got, n)
		if next == "" {
			break
		}
		page.Cursor = next
	}
	if s := strings.Join(got, "|"); s != "100% Juice,A_B Store,AxB Store,Bakery|corn market,Corner Cafe" {
		t.Fatalf("pages = %s", s)
	}

	if out, _, err := f.m.List(ctx, f.b, ListOptions{}, Page{}); err != nil || len(out) != 1 || out[0].Name != "Corner Shop" {
		t.Fatalf("B's merchants = %+v, %v", out, err)
	}
	_, _, err := f.m.List(ctx, f.a, ListOptions{}, Page{Cursor: "%%%"})
	wantValidation(t, err, "cursor")
}

func TestMerchantsSearchContainsAndCounts(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	for _, name := range []string{"Corner Cafe", "Corner Cafe", "Bakery", "The Corner Shop"} {
		f.add(f.a, f.in(f.a, "2026-03-01", 100, name))
	}
	refund := f.in(f.a, "2026-03-02", -50, "Bakery")
	f.add(f.a, refund)
	f.add(f.b, f.in(f.b, "2026-03-01", 100, "Corner Store")) // B's

	out, _, err := f.m.List(ctx, f.a, ListOptions{Query: "corner", Contains: true, IncludeCounts: true}, Page{})
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, m := range out {
		got = append(got, m.Name+":"+formatInt(int64(m.EntryCount)))
	}
	if s := strings.Join(got, ","); s != "Corner Cafe:2,The Corner Shop:1" {
		t.Fatalf("contains corner = %s", s)
	}
	out, _, _ = f.m.List(ctx, f.a, ListOptions{Query: "bak", IncludeCounts: true}, Page{})
	if len(out) != 1 || out[0].EntryCount != 2 { // an expense and a refund
		t.Fatalf("bakery = %+v", out)
	}
	// A prefix search doesn't match mid-name, and counts are off by default.
	out, _, _ = f.m.List(ctx, f.a, ListOptions{Query: "corner"}, Page{})
	if len(out) != 1 || out[0].EntryCount != 0 {
		t.Fatalf("prefix corner = %+v", out)
	}
	out, _, _ = f.m.List(ctx, f.a, ListOptions{Query: "%", Contains: true}, Page{})
	if len(out) != 0 {
		t.Fatalf("wildcard matched: %+v", out)
	}
}

func TestRenameMerchant(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	cafe := f.add(f.a, f.in(f.a, "2026-03-01", 100, "Corner Cafe")).Merchant
	f.add(f.a, f.in(f.a, "2026-03-01", 100, "Bakery"))
	bOwn := f.add(f.b, f.in(f.b, "2026-03-01", 100, "Market")).Merchant

	m, err := f.m.Rename(ctx, f.a, cafe.ID, "  Corner Coffee ")
	if err != nil || m.Name != "Corner Coffee" {
		t.Fatalf("rename = %+v, %v", m, err)
	}
	if exp, _, _ := f.x.List(ctx, f.a, ExpenseFilter{}, Page{}); exp[0].Merchant.Name == "Corner Cafe" || exp[1].Merchant.Name == "Corner Cafe" {
		t.Fatalf("entries still show the old name: %+v", exp)
	}
	if m, err := f.m.Rename(ctx, f.a, cafe.ID, "CORNER COFFEE"); err != nil || m.Name != "CORNER COFFEE" {
		t.Fatalf("case-only rename = %+v, %v", m, err)
	}
	if _, err := f.m.Rename(ctx, f.a, cafe.ID, "bakery"); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("taken name: %v", err)
	}
	if _, err := f.m.Rename(ctx, f.a, cafe.ID, "Market"); err != nil {
		t.Fatalf("B's name is free for A: %v", err)
	}
	if _, err := f.m.Rename(ctx, f.a, bOwn.ID, "Mine"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("renaming B's merchant: %v", err)
	}
	if _, err := f.m.Rename(ctx, f.a, cafe.ID, "  "); err == nil {
		t.Fatal("empty name accepted")
	}
}

func TestMergeMerchants(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	keep := f.add(f.a, f.in(f.a, "2026-03-01", 1000, "Corner Cafe")).Merchant
	dup1 := f.add(f.a, f.in(f.a, "2026-03-05", 250, "corner café")).Merchant
	f.add(f.a, f.in(f.a, "2026-04-01", -100, "corner café"))
	dup2 := f.add(f.a, f.in(f.a, "2026-03-09", 300, "Cnr Cafe")).Merchant
	other := f.add(f.a, f.in(f.a, "2026-03-10", 700, "Bakery")).Merchant
	bOwn := f.add(f.b, f.in(f.b, "2026-03-01", 100, "Cnr Cafe")).Merchant

	tmpl, err := Templates{DB: f.db}.Create(ctx, f.a, "Month")
	if err != nil {
		t.Fatal(err)
	}
	item, err := Templates{DB: f.db}.CreateExpenseItem(ctx, f.a, tmpl.ID, NewTemplateExpenseItem{
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Cnr Cafe", DayOfMonth: 3, AmountCents: 300})
	if err != nil {
		t.Fatal(err)
	}
	st := SavedTrends{DB: f.db}
	trend, err := st.Create(ctx, f.a, NewSavedTrend{Name: "Coffee", MatchType: "merchant", MerchantID: &dup1.ID, Measure: "amount"})
	if err != nil {
		t.Fatal(err)
	}
	sum := Summaries{DB: f.db}
	before3, _ := sum.Monthly(ctx, f.a, "2026-03")
	before4, _ := sum.Monthly(ctx, f.a, "2026-04")

	if _, err := f.m.Merge(ctx, f.a, []int64{keep.ID, keep.ID}, "x"); !errors.Is(err, ErrMergeNeedsTwo) {
		t.Fatalf("one merchant twice: %v", err)
	}
	if _, err := f.m.Merge(ctx, f.a, []int64{keep.ID, bOwn.ID}, "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("B's merchant: %v", err)
	}
	if _, err := f.m.Merge(ctx, f.a, []int64{keep.ID, dup1.ID}, "BAKERY"); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("a name outside the merge: %v", err)
	}

	// Kept name differs only in case from a merged one.
	res, err := f.m.Merge(ctx, f.a, []int64{keep.ID, dup1.ID, dup2.ID}, "CNR CAFE")
	if err != nil {
		t.Fatal(err)
	}
	if res.Merchant.ID != keep.ID || res.Merchant.Name != "CNR CAFE" || res.EntriesChanged != 3 || res.SavedTrendsChanged != 1 {
		t.Fatalf("merge = %+v", res)
	}
	all, _, _ := f.m.List(ctx, f.a, ListOptions{IncludeCounts: true}, Page{})
	if len(all) != 2 || all[0].Name != "Bakery" || all[1].Name != "CNR CAFE" || all[1].EntryCount != 4 || all[0].ID != other.ID {
		t.Fatalf("merchants after merge = %+v", all)
	}
	if got, _ := st.Get(ctx, f.a, trend.ID); got.MerchantID == nil || *got.MerchantID != keep.ID {
		t.Fatalf("saved trend = %+v", got)
	}
	if got, _ := (Templates{DB: f.db}).Get(ctx, f.a, tmpl.ID); got.ExpenseItems[0].ID != item.ID || got.ExpenseItems[0].Merchant.ID != keep.ID {
		t.Fatalf("template item = %+v", got.ExpenseItems)
	}
	after3, _ := sum.Monthly(ctx, f.a, "2026-03")
	after4, _ := sum.Monthly(ctx, f.a, "2026-04")
	if after3.SpentCents != before3.SpentCents || after4.SpentCents != before4.SpentCents {
		t.Fatalf("totals changed: %d→%d, %d→%d", before3.SpentCents, after3.SpentCents, before4.SpentCents, after4.SpentCents)
	}
	// B's merchant of the same name is untouched.
	if out, _, _ := f.m.List(ctx, f.b, ListOptions{}, Page{}); len(out) != 1 || out[0].Name != "Cnr Cafe" {
		t.Fatalf("B's merchants = %+v", out)
	}
}

func TestDeleteMerchant(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	// A merchant whose only expense was deleted is unused.
	stray := f.add(f.a, f.in(f.a, "2026-03-01", 100, "Cofee Shop"))
	if err := f.x.Delete(ctx, f.a, stray.ID); err != nil {
		t.Fatal(err)
	}
	used := f.add(f.a, f.in(f.a, "2026-03-01", 100, "Bakery")).Merchant
	refunded := f.add(f.a, f.in(f.a, "2026-03-02", -50, "Refund Only")).Merchant
	tmpl, err := Templates{DB: f.db}.Create(ctx, f.a, "Month")
	if err != nil {
		t.Fatal(err)
	}
	item, err := Templates{DB: f.db}.CreateExpenseItem(ctx, f.a, tmpl.ID, NewTemplateExpenseItem{
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Gym", DayOfMonth: 3, AmountCents: 300})
	if err != nil {
		t.Fatal(err)
	}
	st := SavedTrends{DB: f.db}
	trend, err := st.Create(ctx, f.a, NewSavedTrend{Name: "Coffee", MatchType: "merchant", MerchantID: &stray.Merchant.ID, Measure: "amount"})
	if err != nil {
		t.Fatal(err)
	}

	all, _, _ := f.m.List(ctx, f.a, ListOptions{IncludeCounts: true}, Page{})
	for _, m := range all {
		if m.ID == stray.Merchant.ID && (m.EntryCount != 0 || m.TemplateItemCount != 0 || m.SavedTrendCount != 1) {
			t.Fatalf("stray counts = %+v", m)
		}
		if m.ID == item.Merchant.ID && m.TemplateItemCount != 1 {
			t.Fatalf("template counts = %+v", m)
		}
	}

	for name, id := range map[string]int64{"expense": used.ID, "refund": refunded.ID, "template item": item.Merchant.ID} {
		if err := f.m.Delete(ctx, f.a, id); !errors.Is(err, ErrMerchantInUse) {
			t.Fatalf("%s in use: %v", name, err)
		}
	}
	if err := f.m.Delete(ctx, f.b, stray.Merchant.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("B deletes A's merchant: %v", err)
	}
	if err := f.m.Delete(ctx, f.a, stray.Merchant.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.m.Delete(ctx, f.a, stray.Merchant.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleted twice: %v", err)
	}
	if _, err := st.Get(ctx, f.a, trend.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("saved trend survived: %v", err)
	}
	if out, _, _ := f.m.List(ctx, f.a, ListOptions{Query: "cofee"}, Page{}); len(out) != 0 {
		t.Fatalf("autocomplete still suggests it: %+v", out)
	}
}
