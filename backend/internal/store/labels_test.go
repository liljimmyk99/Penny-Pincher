package store

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"slices"
	"testing"
	"testing/fstest"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// month returns user's label totals for month, by label id.
func (f *bulkFixture) labelMonth(user int64, month string, id int64) LabelMonth {
	f.t.Helper()
	s, err := Summaries{DB: f.db}.Monthly(context.Background(), user, month)
	if err != nil {
		f.t.Fatal(err)
	}
	i := slices.IndexFunc(s.Labels, func(l LabelMonth) bool { return l.LabelID == id })
	if i < 0 {
		return LabelMonth{}
	}
	return s.Labels[i]
}

func TestLabels(t *testing.T) {
	f := newBulkFixture(t)
	ctx := context.Background()
	store := Labels{DB: f.db}
	seeded, err := store.List(ctx, f.a)
	if err != nil || len(seeded) != 1 || seeded[0].Name != DefaultLabelName {
		t.Fatalf("seeded = %+v, %v", seeded, err)
	}
	id := seeded[0].ID
	if _, err := store.Create(ctx, f.a, "unnecessary"); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("duplicate = %v", err)
	}
	// Another user's label cannot be used, renamed or deleted.
	others, _ := store.List(ctx, f.b)
	_, err = f.x.SetLabels(ctx, f.a, f.e1.ID, []int64{others[0].ID})
	wantInvalid(t, err)
	if err := store.Delete(ctx, f.a, others[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete other's = %v", err)
	}

	bought := f.refund(5000, nil) // 2025-04-01
	labelled, err := f.x.SetLabels(ctx, f.a, bought.ID, []int64{id})
	if err != nil || !slices.Equal(labelled.LabelIDs, []int64{id}) {
		t.Fatalf("set = %+v, %v", labelled, err)
	}
	// A refund linked to it inherits, and counts in its own month.
	ref, err := f.x.Create(ctx, f.a, NewExpense{Date: "2025-05-02", AmountCents: -1000,
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Shop", RefundedExpenseID: &bought.ID})
	if err != nil || !slices.Equal(ref.LabelIDs, []int64{id}) {
		t.Fatalf("refund = %+v, %v", ref, err)
	}
	_, err = f.x.SetLabels(ctx, f.a, ref.ID, []int64{id})
	wantInvalid(t, err)
	if m := f.labelMonth(f.a, "2025-04", id); m.TotalCents != 5000 || m.ExpenseCount != 1 || len(m.Categories) != 1 {
		t.Fatalf("april = %+v", m)
	}
	if m := f.labelMonth(f.a, "2025-05", id); m.TotalCents != -1000 || m.PreviousTotalCents != 5000 {
		t.Fatalf("may = %+v", m)
	}
	y, err := Summaries{DB: f.db}.Yearly(ctx, f.a, 2025)
	if err != nil || y.Labels[0].TotalCents != 4000 || y.Labels[0].MonthCents[3] != 5000 {
		t.Fatalf("year = %+v, %v", y.Labels, err)
	}
	tr, err := Trends{DB: f.db}.ByCategory(ctx, f.a, 2025, &id)
	if err != nil || tr.AllSpending.ThisYearCents[3] != 5000 || tr.AllSpending.ThisYearCents[4] != -1000 {
		t.Fatalf("trend = %+v, %v", tr.AllSpending, err)
	}

	// Bulk delete and undo keep the label.
	res := f.delete(f.a, expIDs(bought), false)
	f.undoBatch(f.a, res.Batch.ID)
	if got := f.expense(f.a, bought.ID); !slices.Equal(got.LabelIDs, []int64{id}) {
		t.Fatalf("after delete undo = %+v", got)
	}

	// Bulk labelling leaves refunds and "confirmed" alone, and undoes.
	f.sql(`UPDATE expenses SET confirmed = 0 WHERE id = ?`, f.e1.ID)
	res = f.apply(f.a, expIDs(f.e1, ref), BulkChanges{AddLabels: []int64{id}}, false)
	if res.Changed != 1 || res.Unchanged != 1 {
		t.Fatalf("bulk = %+v", res)
	}
	if got := f.expense(f.a, f.e1.ID); got.Confirmed || !slices.Equal(got.LabelIDs, []int64{id}) {
		t.Fatalf("labelled = %+v", got)
	}
	f.undoBatch(f.a, res.Batch.ID)
	if got := f.expense(f.a, f.e1.ID); len(got.LabelIDs) != 0 {
		t.Fatalf("after undo = %+v", got)
	}
	_, err = f.edits().Apply(ctx, f.a, BulkTarget{IncomeIDs: []int64{f.i1.ID}}, BulkChanges{AddLabels: []int64{id}}, false, fakeReval)
	wantInvalid(t, err)

	// Turning a labelled expense into a refund drops its labels.
	if _, err := f.x.SetLabels(ctx, f.a, f.e1.ID, []int64{id}); err != nil {
		t.Fatal(err)
	}
	neg := int64(-100)
	if got, err := f.x.Update(ctx, f.a, f.e1.ID, ExpensePatch{AmountCents: &neg}); err != nil || len(got.LabelIDs) != 0 {
		t.Fatalf("to refund = %+v, %v", got, err)
	}

	// Deleting the label keeps the expense.
	if err := store.Delete(ctx, f.a, id); err != nil {
		t.Fatal(err)
	}
	if got := f.expense(f.a, bought.ID); len(got.LabelIDs) != 0 {
		t.Fatalf("after label delete = %+v", got)
	}
}

// Replacing a month deletes its rows, so Undo has to bring their labels back too.
func TestLabelsSurviveReplaceMonthUndo(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	labels, err := Labels{DB: f.db}.List(ctx, f.a)
	if err != nil {
		t.Fatal(err)
	}
	tm := f.simple()
	e := f.expense(f.a, "2026-03-05", 500, nil)
	if _, err := f.x.SetLabels(ctx, f.a, e.ID, []int64{labels[0].ID}); err != nil {
		t.Fatal(err)
	}
	r := f.apply(f.a, "2026-03", tm, ApplyReplaceMonth)
	f.undo(f.a, r.ID)
	got, err := f.x.Get(ctx, f.a, e.ID)
	if err != nil || !slices.Equal(got.LabelIDs, []int64{labels[0].ID}) {
		t.Fatalf("after undo = %+v, %v", got.LabelIDs, err)
	}
}

// Accounts that already exist when 0017 runs get the seeded label.
func TestMigrate0017SeedsExistingUsers(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrations.FS, "*.sql")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	for _, n := range names {
		if n >= "0017" {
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
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	got, err := Labels{DB: db}.List(ctx, uid)
	if err != nil || len(got) != 1 || got[0].Name != DefaultLabelName {
		t.Fatalf("labels = %+v, %v", got, err)
	}
}
