package store

import (
	"context"
	"errors"
	"testing"
)

// fakeReval flags any cell equal to "BAD", so the store's use of the checks is
// tested here; the real rules are tested through the HTTP API. It returns one issue when cells
// holds such a cell, and none otherwise.
func fakeReval(_ string, cells []string) (ImportRow, []ImportIssue) {
	for _, c := range cells {
		if c == "BAD" {
			return ImportRow{}, []ImportIssue{{Column: "Note", Code: "text_too_long", Message: "bad"}}
		}
	}
	return ImportRow{}, nil
}

type bulkFixture struct{ *searchFixture }

// newBulkFixture returns a search fixture with the bulk edit helpers.
func newBulkFixture(t *testing.T) *bulkFixture {
	return &bulkFixture{searchFixture: newSearchFixture(t)}
}

// edits returns the store under test.
func (f *bulkFixture) edits() BulkEdits { return BulkEdits{DB: f.db} }

// apply runs Apply with ch on t as user (a preview when dry is set), failing the test on an error.
func (f *bulkFixture) apply(user int64, t BulkTarget, ch BulkChanges, dry bool) BulkResult {
	f.t.Helper()
	res, err := f.edits().Apply(context.Background(), user, t, ch, dry, fakeReval)
	if err != nil {
		f.t.Fatal(err)
	}
	return res
}

// expense reads user's expense id, failing the test when it is missing.
func (f *bulkFixture) expense(user, id int64) Expense {
	f.t.Helper()
	x, err := f.x.Get(context.Background(), user, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return x
}

// incomeEntry reads user a's income entry id, failing the test when it is missing.
func (f *bulkFixture) incomeEntry(id int64) IncomeEntry {
	f.t.Helper()
	e, err := f.inc.Get(context.Background(), f.a, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return e
}

// expIDs returns a target naming the expenses xs.
func expIDs(xs ...Expense) BulkTarget {
	t := BulkTarget{}
	for _, x := range xs {
		t.ExpenseIDs = append(t.ExpenseIDs, x.ID)
	}
	return t
}

// wantInvalid fails the test unless err is a validation error.
func wantInvalid(t *testing.T, err error) {
	t.Helper()
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, want a validation error", err)
	}
}

func TestBulkEditOnlySentFieldsChange(t *testing.T) {
	f := newBulkFixture(t)
	housing := f.byName(f.a, "Housing").ID
	res := f.apply(f.a, expIDs(f.e1, f.e4), BulkChanges{CategoryID: &housing}, false)
	if res.Matched != 2 || res.Changed != 2 || res.Unchanged != 0 || res.Batch == nil || len(res.Items) != 2 {
		t.Fatalf("result = %+v", res)
	}
	got := f.expense(f.a, f.e1.ID)
	if got.CategoryID != housing || got.Merchant.Name != "Shop" || got.AmountCents != 1250 ||
		got.Date != "2024-03-05" || got.Note == nil || *got.Note != "Lunch with Bob" {
		t.Fatalf("after = %+v", got)
	}
	if other := f.expense(f.a, f.e3.ID); other.CategoryID == housing {
		t.Fatal("an entry outside the target changed")
	}
	// The same change again leaves everything alone and stores no batch.
	again := f.apply(f.a, expIDs(f.e1, f.e4), BulkChanges{CategoryID: &housing}, false)
	if again.Changed != 0 || again.Unchanged != 2 || again.Batch != nil {
		t.Fatalf("repeat = %+v", again)
	}
}

func TestBulkEditDates(t *testing.T) {
	f := newBulkFixture(t)
	mk := func(date string) Expense {
		x, err := f.x.Create(context.Background(), f.a, NewExpense{Date: date, AmountCents: 100,
			CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Dates", Confirmed: true})
		if err != nil {
			t.Fatal(err)
		}
		return x
	}
	cases := []struct {
		name   string
		change DateChange
		in     string
		want   string
	}{
		{"exact", DateChange{Exact: "2023-12-25"}, "2024-02-10", "2023-12-25"},
		{"day keeps month and year", DateChange{Day: 15}, "2024-02-10", "2024-02-15"},
		{"31 in a leap february", DateChange{Day: 31}, "2024-02-10", "2024-02-29"},
		{"31 in a plain february", DateChange{Day: 31}, "2023-02-10", "2023-02-28"},
		{"30 in february", DateChange{Day: 30}, "2023-02-01", "2023-02-28"},
		{"29 in a plain february", DateChange{Day: 29}, "2023-02-01", "2023-02-28"},
		{"31 in april", DateChange{Day: 31}, "2024-04-10", "2024-04-30"},
		{"31 in january", DateChange{Day: 31}, "2024-01-10", "2024-01-31"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			x := mk(c.in)
			ch := c.change
			f.apply(f.a, expIDs(x), BulkChanges{Date: &ch}, false)
			if got := f.expense(f.a, x.ID).Date; got != c.want {
				t.Fatalf("date = %s, want %s", got, c.want)
			}
		})
	}
	// One day-of-month edit moves every entry within its own month.
	a, b := mk("2024-02-02"), mk("2023-04-03")
	f.apply(f.a, expIDs(a, b), BulkChanges{Date: &DateChange{Day: 30}}, false)
	if f.expense(f.a, a.ID).Date != "2024-02-29" || f.expense(f.a, b.ID).Date != "2023-04-30" {
		t.Fatal("day of month did not keep each entry's month")
	}
}

func TestBulkEditMixedSelection(t *testing.T) {
	f := newBulkFixture(t)
	mixed := BulkTarget{ExpenseIDs: []int64{f.e1.ID}, IncomeIDs: []int64{f.i1.ID}}
	housing, other := f.byName(f.a, "Housing").ID, f.src(f.a, "Other").ID
	for name, ch := range map[string]BulkChanges{
		"category": {CategoryID: &housing}, "source": {SourceID: &other}, "merchant": {Merchant: sp("X")},
		"amount": {Amount: ip(5)}, "gross": {Gross: ip(5)},
	} {
		_, err := f.edits().Apply(context.Background(), f.a, mixed, ch, false, fakeReval)
		if err == nil {
			t.Fatalf("%s accepted on a mixed selection", name)
		}
		wantInvalid(t, err)
	}
	res := f.apply(f.a, mixed, BulkChanges{Date: &DateChange{Exact: "2024-05-01"}, Note: sp("both")}, false)
	if res.Changed != 2 || f.expense(f.a, f.e1.ID).Date != "2024-05-01" || f.incomeEntry(f.i1.ID).Date != "2024-05-01" ||
		*f.incomeEntry(f.i1.ID).Note != "both" {
		t.Fatalf("mixed edit = %+v", res)
	}
	// A kind-specific field on the wrong kind is refused too.
	_, err := f.edits().Apply(context.Background(), f.a, expIDs(f.e1), BulkChanges{Gross: ip(5)}, false, fakeReval)
	wantInvalid(t, err)
	_, err = f.edits().Apply(context.Background(), f.a, BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{Amount: ip(5)}, false, fakeReval)
	wantInvalid(t, err)
}

func TestBulkEditAmountsAndRefunds(t *testing.T) {
	f := newBulkFixture(t)
	f.apply(f.a, expIDs(f.e1, f.e3), BulkChanges{Amount: ip(500)}, false)
	if f.expense(f.a, f.e1.ID).AmountCents != 500 || f.expense(f.a, f.e3.ID).AmountCents != -500 {
		t.Fatal("expense must be positive and refund negative")
	}
	_, err := f.edits().Apply(context.Background(), f.a, expIDs(f.e1), BulkChanges{Amount: ip(0)}, false, fakeReval)
	wantInvalid(t, err)

	f.apply(f.a, BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{Gross: ip(20000), Net: ip(15000)}, false)
	got := f.incomeEntry(f.i1.ID)
	if got.GrossCents != 20000 || got.NetCents != 15000 || got.GrossTaxableCents != 9000 {
		t.Fatalf("income = %+v", got)
	}
}

func TestBulkEditNewMerchantAndDryRun(t *testing.T) {
	f := newBulkFixture(t)
	merchants := func() int {
		var n int
		if err := f.db.QueryRow(`SELECT count(*) FROM merchants WHERE user_id = ?`, f.a).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	before := merchants()
	pre := f.apply(f.a, BulkTarget{Filter: &SearchFilter{Q: "shop"}}, BulkChanges{Merchant: sp("Brand New")}, true)
	if !pre.DryRun || pre.Matched != 2 || pre.Changed != 2 || pre.Batch != nil ||
		len(pre.CreatedMerchants) != 1 || pre.CreatedMerchants[0] != "Brand New" {
		t.Fatalf("preview = %+v", pre)
	}
	if pre.Items[0].Before.Merchant != "Shop" || pre.Items[0].After.Merchant != "Brand New" {
		t.Fatalf("preview item = %+v", pre.Items[0])
	}
	if merchants() != before || f.expense(f.a, f.e1.ID).Merchant.Name != "Shop" {
		t.Fatal("a preview wrote something")
	}
	applied := f.apply(f.a, BulkTarget{Filter: &SearchFilter{Q: "shop"}}, BulkChanges{Merchant: sp("brand new")}, false)
	if applied.Changed != 2 || merchants() != before+1 || len(applied.CreatedMerchants) != 1 {
		t.Fatalf("apply = %+v merchants=%d", applied, merchants())
	}
	// A stored merchant is matched case-insensitively, not created again.
	again := f.apply(f.a, expIDs(f.e4), BulkChanges{Merchant: sp("BRAND NEW")}, false)
	if len(again.CreatedMerchants) != 0 || merchants() != before+1 {
		t.Fatalf("second apply created a merchant: %+v", again)
	}
}

func TestBulkEditFilterTargetAndTenancy(t *testing.T) {
	f := newBulkFixture(t)
	res := f.apply(f.a, BulkTarget{Filter: &SearchFilter{Q: "shop"}}, BulkChanges{Note: sp("tagged")}, false)
	if res.Matched != 2 {
		t.Fatalf("matched = %d", res.Matched)
	}
	if n := f.expense(f.b, f.eB.ID).Note; n != nil {
		t.Fatalf("another user's expense changed: %v", *n)
	}
	// Another user's ids are refused, whatever the kind.
	_, err := f.edits().Apply(context.Background(), f.b, expIDs(f.e1), BulkChanges{Note: sp("x")}, false, fakeReval)
	wantInvalid(t, err)
	_, err = f.edits().Apply(context.Background(), f.b, BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{Note: sp("x")}, false, fakeReval)
	wantInvalid(t, err)
	// B's filter never reaches A's entries.
	b := f.apply(f.b, BulkTarget{Filter: &SearchFilter{}}, BulkChanges{Note: sp("b only")}, false)
	if b.Matched != 1 || f.expense(f.a, f.e1.ID).Note == nil || *f.expense(f.a, f.e1.ID).Note != "tagged" {
		t.Fatalf("B's edit = %+v", b)
	}
	// An empty selection is a no-op, not an error.
	none := f.apply(f.a, BulkTarget{Filter: &SearchFilter{Q: "zzz"}}, BulkChanges{Note: sp("x")}, false)
	if none.Matched != 0 || none.Batch != nil {
		t.Fatalf("empty = %+v", none)
	}
	// Note "" clears it.
	f.apply(f.a, expIDs(f.e1), BulkChanges{Note: sp("")}, false)
	if f.expense(f.a, f.e1.ID).Note != nil {
		t.Fatal("note not cleared")
	}
}

func TestBulkEditValidation(t *testing.T) {
	f := newBulkFixture(t)
	housing := f.byName(f.a, "Housing").ID
	bad := int64(999999)
	cases := map[string]struct {
		t  BulkTarget
		ch BulkChanges
	}{
		"nothing to change":     {expIDs(f.e1), BulkChanges{}},
		"no target":             {BulkTarget{}, BulkChanges{CategoryID: &housing}},
		"ids and filter":        {BulkTarget{ExpenseIDs: []int64{f.e1.ID}, Filter: &SearchFilter{}}, BulkChanges{CategoryID: &housing}},
		"unknown id":            {BulkTarget{ExpenseIDs: []int64{bad}}, BulkChanges{CategoryID: &housing}},
		"unknown category":      {expIDs(f.e1), BulkChanges{CategoryID: &bad}},
		"unknown source":        {BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{SourceID: &bad}},
		"bad exact date":        {expIDs(f.e1), BulkChanges{Date: &DateChange{Exact: "2024-02-30"}}},
		"bad day":               {expIDs(f.e1), BulkChanges{Date: &DateChange{Day: 32}}},
		"empty date":            {expIDs(f.e1), BulkChanges{Date: &DateChange{}}},
		"blank merchant":        {expIDs(f.e1), BulkChanges{Merchant: sp("  ")}},
		"negative gross":        {BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{Gross: ip(-1)}},
		"filter value":          {BulkTarget{Filter: &SearchFilter{Month: 13}}, BulkChanges{CategoryID: &housing}},
		"someone else's source": {BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{SourceID: ip(f.src(f.b, "Other").ID)}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := f.edits().Apply(context.Background(), f.a, c.t, c.ch, false, fakeReval)
			wantInvalid(t, err)
		})
	}
	if x := f.expense(f.a, f.e1.ID); x.CategoryID == housing {
		t.Fatal("a refused edit changed something")
	}
}

func TestBulkEditChecksBlockApply(t *testing.T) {
	f := newBulkFixture(t)
	pre := f.apply(f.a, expIDs(f.e1, f.e2), BulkChanges{Note: sp("BAD")}, true)
	if len(pre.Problems) != 2 || pre.Problems[0].Code != "text_too_long" || pre.Batch != nil {
		t.Fatalf("preview problems = %+v", pre.Problems)
	}
	_, err := f.edits().Apply(context.Background(), f.a, expIDs(f.e1, f.e2), BulkChanges{Note: sp("BAD")}, false, fakeReval)
	var pe *BulkProblemsError
	if !errors.As(err, &pe) || len(pe.Problems) != 2 {
		t.Fatalf("err = %v", err)
	}
	if n := f.expense(f.a, f.e1.ID).Note; n == nil || *n != "Lunch with Bob" {
		t.Fatal("an edit with problems wrote something")
	}
	if h, _ := f.edits().List(context.Background(), f.a); len(h.Items) != 0 {
		t.Fatal("a refused edit stored a batch")
	}
}

func TestBulkEditConfirmsAndUndoRestoresIt(t *testing.T) {
	f := newBulkFixture(t)
	un, err := f.x.Create(context.Background(), f.a, NewExpense{Date: "2024-06-01", AmountCents: 100,
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Unsure", Confirmed: false})
	if err != nil {
		t.Fatal(err)
	}
	res := f.apply(f.a, expIDs(un), BulkChanges{Note: sp("checked")}, false)
	if !f.expense(f.a, un.ID).Confirmed {
		t.Fatal("an edited entry should be confirmed")
	}
	if _, err := f.edits().Undo(context.Background(), f.a, res.Batch.ID); err != nil {
		t.Fatal(err)
	}
	got := f.expense(f.a, un.ID)
	if got.Confirmed || got.Note != nil {
		t.Fatalf("undo left %+v", got)
	}
}

func TestBulkEditUndoRedo(t *testing.T) {
	f := newBulkFixture(t)
	ctx := context.Background()
	housing := f.byName(f.a, "Housing").ID
	one := f.apply(f.a, expIDs(f.e1), BulkChanges{CategoryID: &housing}, false)
	two := f.apply(f.a, expIDs(f.e1, f.e2), BulkChanges{Note: sp("two")}, false)
	if !two.History.CanUndo || two.History.CanRedo || len(two.History.Items) != 2 || two.History.Items[0].ID != two.Batch.ID {
		t.Fatalf("history = %+v", two.History)
	}

	// Only the newest batch can be undone.
	if _, err := f.edits().Undo(ctx, f.a, one.Batch.ID); !errors.Is(err, ErrNotLatestBatch) {
		t.Fatalf("undo of an older batch: %v", err)
	}
	if _, err := f.edits().Redo(ctx, f.a, two.Batch.ID); !errors.Is(err, ErrNothingToRedo) {
		t.Fatalf("redo of a batch that was not undone: %v", err)
	}
	// Other users cannot see the batch.
	if _, err := f.edits().Undo(ctx, f.b, two.Batch.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("B undid A's batch: %v", err)
	}

	r, err := f.edits().Undo(ctx, f.a, two.Batch.ID)
	if err != nil || r.Restored != 2 || r.Skipped != 0 || !r.History.CanRedo || !r.History.CanUndo {
		t.Fatalf("undo = %+v, %v", r, err)
	}
	if x := f.expense(f.a, f.e1.ID); x.CategoryID != housing || x.Note == nil || *x.Note != "Lunch with Bob" {
		t.Fatalf("after undo = %+v", x)
	}
	// Undone is not undone twice.
	if _, err := f.edits().Undo(ctx, f.a, two.Batch.ID); !errors.Is(err, ErrNotLatestBatch) {
		t.Fatalf("second undo: %v", err)
	}
	// Redo only the batch undone last.
	if _, err := f.edits().Redo(ctx, f.a, one.Batch.ID); !errors.Is(err, ErrNothingToRedo) {
		t.Fatalf("redo of the wrong batch: %v", err)
	}
	if r, err = f.edits().Redo(ctx, f.a, two.Batch.ID); err != nil || r.Restored != 2 || r.History.CanRedo {
		t.Fatalf("redo = %+v, %v", r, err)
	}
	if x := f.expense(f.a, f.e1.ID); x.Note == nil || *x.Note != "two" {
		t.Fatalf("after redo = %+v", x)
	}

	// A new edit clears the batch waiting for redo.
	if _, err := f.edits().Undo(ctx, f.a, two.Batch.ID); err != nil {
		t.Fatal(err)
	}
	three := f.apply(f.a, expIDs(f.e4), BulkChanges{Note: sp("three")}, false)
	if three.History.CanRedo || len(three.History.Items) != 2 {
		t.Fatalf("history after a new edit = %+v", three.History)
	}
	if _, err := f.edits().Redo(ctx, f.a, two.Batch.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("redo of a dropped batch: %v", err)
	}

	// Undoing a second batch drops the redo of the first.
	if _, err := f.edits().Undo(ctx, f.a, three.Batch.ID); err != nil {
		t.Fatal(err)
	}
	if r, err = f.edits().Undo(ctx, f.a, one.Batch.ID); err != nil || len(r.History.Items) != 1 || !r.History.CanRedo {
		t.Fatalf("undo of the older batch = %+v, %v", r, err)
	}
	if x := f.expense(f.a, f.e1.ID); x.CategoryID == housing {
		t.Fatal("category not restored")
	}
}

func TestBulkEditUndoSkipsDeletedEntries(t *testing.T) {
	f := newBulkFixture(t)
	ctx := context.Background()
	res := f.apply(f.a, expIDs(f.e1, f.e2), BulkChanges{Note: sp("n")}, false)
	if err := f.x.Delete(ctx, f.a, f.e1.ID); err != nil {
		t.Fatal(err)
	}
	r, err := f.edits().Undo(ctx, f.a, res.Batch.ID)
	if err != nil || r.Restored != 1 || r.Skipped != 1 {
		t.Fatalf("undo = %+v, %v", r, err)
	}
}

func TestBulkEditKeepsLatestBatchesOnly(t *testing.T) {
	f := newBulkFixture(t)
	for i := 0; i < MaxBulkBatches+3; i++ {
		note := "n" + string(rune('a'+i%26)) + string(rune('a'+i/26))
		f.apply(f.a, expIDs(f.e1), BulkChanges{Note: &note}, false)
	}
	h, err := f.edits().List(context.Background(), f.a)
	if err != nil || len(h.Items) != MaxBulkBatches {
		t.Fatalf("batches = %d, %v", len(h.Items), err)
	}
	var n int
	if err := f.db.QueryRow(`SELECT count(*) FROM bulk_edit_entries WHERE user_id = ?`, f.a).Scan(&n); err != nil || n != MaxBulkBatches {
		t.Fatalf("snapshots = %d, %v", n, err)
	}
}

func TestDeleteAllDataRemovesBatches(t *testing.T) {
	f := newBulkFixture(t)
	f.apply(f.a, expIDs(f.e1), BulkChanges{Note: sp("x")}, false)
	if _, err := DeleteAllData(context.Background(), f.db, f.a); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := f.db.QueryRow(`SELECT count(*) FROM bulk_edits`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("batches left = %d, %v", n, err)
	}
}
