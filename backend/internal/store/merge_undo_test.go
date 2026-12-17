package store

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestUndoMergeMerchants(t *testing.T) {
	f := newExpFixture(t)
	ctx := context.Background()
	now := time.Now()
	f.m.Now = func() time.Time { return now }

	keep := f.add(f.a, f.in(f.a, "2026-03-01", 1000, "Corner Cafe")).Merchant
	moved := f.add(f.a, f.in(f.a, "2026-03-05", 250, "corner café"))
	dup := moved.Merchant
	edited := f.add(f.a, f.in(f.a, "2026-03-06", 100, "corner café"))
	cnr := f.add(f.a, f.in(f.a, "2026-03-09", 300, "Cnr Cafe")).Merchant
	tmpls := Templates{DB: f.db}
	tmpl, err := tmpls.Create(ctx, f.a, "Month")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tmpls.CreateExpenseItem(ctx, f.a, tmpl.ID, NewTemplateExpenseItem{
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Cnr Cafe", DayOfMonth: 3, AmountCents: 300}); err != nil {
		t.Fatal(err)
	}
	st := SavedTrends{DB: f.db}
	// Narrowed to a category (#403): merge and undo move only the merchant.
	food := f.byName(f.a, "Food").ID
	trend, err := st.Create(ctx, f.a, NewSavedTrend{Name: "Coffee", MatchType: "merchant", MerchantID: &dup.ID,
		CategoryID: &food, Measure: "amount"})
	if err != nil {
		t.Fatal(err)
	}
	names := func(user int64) map[int64]string {
		t.Helper()
		all, _, err := f.m.List(ctx, user, ListOptions{}, Page{})
		if err != nil {
			t.Fatal(err)
		}
		out := map[int64]string{}
		for _, m := range all {
			out[m.ID] = m.Name
		}
		return out
	}
	merchantOf := func(id int64) (got int64) {
		t.Helper()
		if err := f.db.QueryRow(`SELECT merchant_id FROM expenses WHERE id = ?`, id).Scan(&got); err != nil {
			t.Fatal(err)
		}
		return got
	}

	other := f.add(f.a, f.in(f.a, "2026-03-10", 700, "Bakery"))

	// The new name is a case variant of a merged one.
	res, err := f.m.Merge(ctx, f.a, []int64{keep.ID, dup.ID, cnr.ID}, "CNR CAFE")
	if err != nil {
		t.Fatal(err)
	}
	if tr, _ := st.Get(ctx, f.a, trend.ID); *tr.MerchantID != keep.ID || tr.CategoryID == nil || *tr.CategoryID != food {
		t.Fatalf("merged trend = %+v", tr)
	}
	if _, err := f.m.UndoMerge(ctx, f.b, res.UndoID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("B undoing A's merge: %v", err)
	}
	// Edited to another merchant since: stays there. Added since: stays on the kept one.
	if _, err := f.db.Exec(`UPDATE expenses SET merchant_id = ? WHERE id = ?`, other.Merchant.ID, edited.ID); err != nil {
		t.Fatal(err)
	}
	added := f.add(f.a, f.in(f.a, "2026-03-11", 50, "cnr cafe"))

	out, err := f.m.UndoMerge(ctx, f.a, res.UndoID)
	if err != nil || out.EntriesChanged != 2 || out.SavedTrendsChanged != 1 {
		t.Fatalf("undo = %+v, %v", out, err)
	}
	got := names(f.a)
	if len(got) != 4 || got[keep.ID] != "Corner Cafe" || got[dup.ID] != "corner café" || got[cnr.ID] != "Cnr Cafe" {
		t.Fatalf("merchants = %v", got)
	}
	if merchantOf(moved.ID) != dup.ID || merchantOf(edited.ID) != other.Merchant.ID || merchantOf(added.ID) != keep.ID {
		t.Fatalf("expenses on %d, %d, %d", merchantOf(moved.ID), merchantOf(edited.ID), merchantOf(added.ID))
	}
	if tr, _ := st.Get(ctx, f.a, trend.ID); tr.MerchantID == nil || *tr.MerchantID != dup.ID ||
		tr.CategoryID == nil || *tr.CategoryID != food {
		t.Fatalf("saved trend = %+v", tr)
	}
	if tp, _ := tmpls.Get(ctx, f.a, tmpl.ID); tp.ExpenseItems[0].Merchant.ID != cnr.ID {
		t.Fatalf("template item = %+v", tp.ExpenseItems)
	}
	if _, err := f.m.UndoMerge(ctx, f.a, res.UndoID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("undo twice: %v", err)
	}

	// Latest only, then the older one.
	first, err := f.m.Merge(ctx, f.a, []int64{keep.ID, dup.ID}, "Corner Cafe")
	if err != nil {
		t.Fatal(err)
	}
	second, err := f.m.Merge(ctx, f.a, []int64{keep.ID, cnr.ID}, "Corner Cafe")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.m.UndoMerge(ctx, f.a, first.UndoID); !errors.Is(err, ErrNotLatestBatch) {
		t.Fatalf("older merge: %v", err)
	}
	// A merged name re-created since blocks undo and changes nothing.
	again := f.add(f.a, f.in(f.a, "2026-03-12", 10, "CNR cafe")).Merchant
	if _, err := f.m.UndoMerge(ctx, f.a, second.UndoID); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("re-created name: %v", err)
	}
	if _, err := f.m.Rename(ctx, f.a, again.ID, "Elsewhere"); err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{second.UndoID, first.UndoID} {
		if _, err := f.m.UndoMerge(ctx, f.a, id); err != nil {
			t.Fatalf("undo %d: %v", id, err)
		}
	}

	last, err := f.m.Merge(ctx, f.a, []int64{keep.ID, dup.ID}, "Corner Cafe")
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(UndoWindow + time.Second)
	if _, err := f.m.UndoMerge(ctx, f.a, last.UndoID); !errors.Is(err, ErrRestoreExpired) {
		t.Fatalf("expired: %v", err)
	}

	// A merged id reused since (SQLite reuses the highest): a new one is picked.
	high := f.add(f.a, f.in(f.a, "2026-03-13", 10, "Deli"))
	reuse, err := f.m.Merge(ctx, f.a, []int64{keep.ID, high.Merchant.ID}, "Corner Cafe")
	if err != nil {
		t.Fatal(err)
	}
	squatter := f.add(f.a, f.in(f.a, "2026-03-14", 10, "Squatter")).Merchant
	if squatter.ID != high.Merchant.ID {
		t.Fatalf("id not reused: %d, %d", squatter.ID, high.Merchant.ID)
	}
	if _, err := f.m.UndoMerge(ctx, f.a, reuse.UndoID); err != nil {
		t.Fatal(err)
	}
	if got := merchantOf(high.ID); got == squatter.ID || names(f.a)[got] != "Deli" {
		t.Fatalf("expense on %d, merchants %v", got, names(f.a))
	}
}
