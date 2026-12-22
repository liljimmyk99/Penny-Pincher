package store

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"reflect"
	"testing"
	"testing/fstest"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// dump is every column of every entry of the user, for before/after checks.
func (f *monthFixture) dump(user int64) []string {
	f.t.Helper()
	rows, err := f.db.Query(`SELECT quote(id)||quote(category_id)||quote(merchant_id)||quote(occurred_on)||quote(amount_cents)||
		quote(note)||quote(refunded_expense_id)||quote(confirmed)||quote(template_apply_id)||quote(import_id)||
		quote(created_at)||quote(updated_at) FROM expenses WHERE user_id = ?1
		UNION ALL SELECT quote(id)||quote(income_source_id)||quote(received_on)||quote(gross_cents)||
		quote(gross_taxable_cents)||quote(net_cents)||quote(note)||quote(confirmed)||quote(template_apply_id)||
		quote(import_id)||quote(created_at)||quote(updated_at) FROM income_entries WHERE user_id = ?1 ORDER BY 1`, user)
	if err != nil {
		f.t.Fatal(err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			f.t.Fatal(err)
		}
		out = append(out, s)
	}
	return out
}

// undo undoes user's template apply with id apply, failing the test on an error.
func (f *monthFixture) undo(user, apply int64) UndoResult {
	f.t.Helper()
	u, err := f.mo.Undo(context.Background(), user, apply)
	if err != nil {
		f.t.Fatal(err)
	}
	return u
}

// simple is a template with one Housing expense and one "Other" income item.
func (f *monthFixture) simple() int64 {
	tm := f.newTemplate(f.a, "Month")
	f.expenseItem(f.a, tm.ID, 10)
	f.incomeItem(f.a, tm.ID, 10)
	return tm.ID
}

func TestApplyAddMissing(t *testing.T) {
	f := newMonthFixture(t)
	tm := f.newTemplate(f.a, "Month")
	// Two items for the same category and merchant, and two for one source.
	f.expenseItem(f.a, tm.ID, 1)
	f.expenseItem(f.a, tm.ID, 2)
	f.incomeItem(f.a, tm.ID, 1)
	f.incomeItem(f.a, tm.ID, 15)
	housing, food := f.byName(f.a, "Housing").ID, f.byName(f.a, "Food").ID
	add := func(cat int64, merchant string, cents int64, date string) {
		if _, err := f.x.Create(context.Background(), f.a, NewExpense{Date: date, AmountCents: cents,
			CategoryID: cat, MerchantName: merchant}); err != nil {
			t.Fatal(err)
		}
	}
	// None of these cover an item: a refund, another category, another
	// merchant, another month.
	add(housing, "Landlord", -500, "2026-03-05")
	add(food, "Landlord", 500, "2026-03-05")
	add(housing, "Other Landlord", 500, "2026-03-05")
	add(housing, "Landlord", 500, "2026-04-05")
	// These cover one of each: any day, unconfirmed, any case.
	add(housing, "LANDLORD", 700, "2026-03-28")
	f.income(f.a, "2026-03-27")
	before := f.dump(f.a)

	r := f.apply(f.a, "2026-03", tm.ID, ApplyAddMissing)
	if r.ExpenseCount != 1 || r.IncomeEntryCount != 1 || r.SkippedCount != 2 || r.RemovedExpenseCount != 0 || r.Restorable {
		t.Fatalf("result = %+v", r)
	}
	// The later item of each pair is the one added.
	var day string
	if err := f.db.QueryRow(`SELECT occurred_on FROM expenses WHERE template_apply_id = ?`, r.ID).Scan(&day); err != nil || day != "2026-03-02" {
		t.Fatalf("added on %s, %v", day, err)
	}
	again := f.apply(f.a, "2026-03", tm.ID, ApplyAddMissing)
	if again.ExpenseCount != 0 || again.IncomeEntryCount != 0 || again.SkippedCount != 4 {
		t.Fatalf("again = %+v", again)
	}
	if u := f.undo(f.a, r.ID); u != (UndoResult{RemovedExpenseCount: 1, RemovedIncomeEntryCount: 1}) {
		t.Fatalf("undo = %+v", u)
	}
	if got := f.dump(f.a); !reflect.DeepEqual(got, before) {
		t.Fatalf("month after undo = %v, want %v", got, before)
	}
	var ve *ValidationError
	if _, err := f.mo.ApplyTemplate(context.Background(), f.a, "2026-03", tm.ID, "reset"); !errors.As(err, &ve) || ve.Field != "mode" {
		t.Fatalf("bad mode: %v", err)
	}
}

func TestReplaceMonthRoundTrip(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	tm := f.simple()

	earlier := f.apply(f.a, "2026-03", tm, ApplyAddMissing)
	feb := f.expense(f.a, "2026-02-10", 3000, nil)
	f.expense(f.a, "2026-03-05", -1000, &feb.ID) // month -> outside
	mar := f.expense(f.a, "2026-03-20", 8000, nil)
	f.expense(f.a, "2026-03-25", -100, &mar.ID) // inside the month
	apr := f.expense(f.a, "2026-04-02", -2000, &mar.ID)
	f.income(f.a, "2026-03-01")
	f.expense(f.b, "2026-03-15", 999, nil)
	before, beforeB := f.dump(f.a), f.dump(f.b)

	r := f.apply(f.a, "2026-03", tm, ApplyReplaceMonth)
	if r.RemovedExpenseCount != 4 || r.RemovedIncomeEntryCount != 2 || r.ExpenseCount != 1 || r.IncomeEntryCount != 1 ||
		r.SkippedCount != 0 || !r.Restorable {
		t.Fatalf("replace = %+v", r)
	}
	if xs, es := f.expenses(f.a, "2026-03"), f.incomes(f.a, "2026-03"); len(xs) != 1 || len(es) != 1 {
		t.Fatalf("month = %+v %+v", xs, es)
	}
	if got, err := f.x.Get(ctx, f.a, apr.ID); err != nil || got.RefundedExpenseID != nil {
		t.Fatalf("april refund = %+v, %v", got, err)
	}
	// The earlier apply is kept, with nothing left of its own.
	applies, err := f.mo.ListApplies(ctx, f.a, "2026-03")
	if err != nil || len(applies) != 2 || applies[1].ID != earlier.ID || applies[1].ExpenseCount != 0 {
		t.Fatalf("applies = %+v, %v", applies, err)
	}
	// Another user can neither see nor undo it.
	if _, err := f.mo.Undo(ctx, f.b, r.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other user's undo: %v", err)
	}
	if got := f.dump(f.b); !reflect.DeepEqual(got, beforeB) {
		t.Fatalf("user B = %v", got)
	}

	// A confirmed copy is discarded too; a hand-added entry stays.
	if _, _, err := f.mo.ConfirmAll(ctx, f.a, "2026-03"); err != nil {
		t.Fatal(err)
	}
	manual := f.expense(f.a, "2026-03-30", 123, nil)
	u := f.undo(f.a, r.ID)
	if u != (UndoResult{1, 1, 4, 2}) {
		t.Fatalf("undo = %+v", u)
	}
	if err := f.x.Delete(ctx, f.a, manual.ID); err != nil {
		t.Fatalf("hand-added entry: %v", err)
	}
	// Ids, links (both directions) and every column are as they were.
	if got := f.dump(f.a); !reflect.DeepEqual(got, before) {
		t.Fatalf("after undo:\n%v\nwant:\n%v", got, before)
	}
	if u := f.undo(f.a, r.ID); u != (UndoResult{}) {
		t.Fatalf("second undo = %+v", u)
	}
	if got := f.dump(f.a); !reflect.DeepEqual(got, before) {
		t.Fatalf("after second undo = %v", got)
	}
	if n := f.count(`SELECT count(*) FROM template_applies WHERE snapshot IS NOT NULL`); n != 0 {
		t.Fatalf("snapshots kept = %d", n)
	}

	// An empty month needs no snapshot.
	if r := f.apply(f.a, "2026-06", tm, ApplyReplaceMonth); r.Restorable || r.RemovedExpenseCount != 0 || r.ExpenseCount != 1 {
		t.Fatalf("empty replace = %+v", r)
	}
}

func TestReplaceMonthSuperseded(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	tm := f.simple()
	f.expense(f.a, "2026-03-20", 8000, nil)
	original := f.dump(f.a)

	first := f.apply(f.a, "2026-03", tm, ApplyReplaceMonth)
	// An apply that adds nothing supersedes nothing.
	f.apply(f.a, "2026-03", tm, ApplyAddMissing)
	if applies, _ := f.mo.ListApplies(ctx, f.a, "2026-03"); !applies[1].Restorable {
		t.Fatalf("applies = %+v", applies)
	}
	second := f.apply(f.a, "2026-03", tm, ApplyReplaceMonth)
	before := f.dump(f.a)
	if _, err := f.mo.Undo(ctx, f.a, first.ID); !errors.Is(err, ErrApplySuperseded) {
		t.Fatalf("superseded undo: %v", err)
	}
	if got := f.dump(f.a); !reflect.DeepEqual(got, before) {
		t.Fatal("refused undo changed the month")
	}
	f.undo(f.a, second.ID)
	f.undo(f.a, first.ID)
	if got := f.dump(f.a); !reflect.DeepEqual(got, original) {
		t.Fatalf("after undoing both = %v, want %v", got, original)
	}
}

func TestRestoreAfterChanges(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	tm := f.simple()
	cat, err := f.c.Create(ctx, f.a, NewCategory{Name: "Pets"})
	if err != nil {
		t.Fatal(err)
	}
	job, err := f.s.Create(ctx, f.a, "Gig")
	if err != nil {
		t.Fatal(err)
	}
	vet, err := f.x.Create(ctx, f.a, NewExpense{Date: "2026-03-04", AmountCents: 4000, CategoryID: cat.ID,
		MerchantName: "Vet", Confirmed: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.inc.Create(ctx, f.a, NewIncomeEntry{SourceID: job.ID, Date: "2026-03-04",
		GrossCents: 100, GrossTaxableCents: 90, NetCents: 80}); err != nil {
		t.Fatal(err)
	}
	feb := f.expense(f.a, "2026-02-10", 3000, nil)
	refund := f.expense(f.a, "2026-03-05", -1000, &feb.ID)
	imp := f.exec(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'x.xlsx', 'completed')`, f.a)
	imported := f.expense(f.a, "2026-03-06", 500, nil)
	f.exec(`UPDATE expenses SET import_id = ? WHERE id = ?`, imp, imported.ID)

	r := f.apply(f.a, "2026-03", tm, ApplyReplaceMonth)
	if err := f.c.Delete(ctx, f.a, cat.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.s.Delete(ctx, f.a, job.ID); err != nil {
		t.Fatal(err)
	}
	if err := (Merchants{DB: f.db}).Delete(ctx, f.a, vet.Merchant.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.x.Delete(ctx, f.a, feb.ID); err != nil {
		t.Fatal(err)
	}
	f.exec(`UPDATE imports SET status = 'undone' WHERE id = ?`, imp)
	// Another user's row takes the vet expense's id.
	f.exec(`INSERT INTO expenses (id, user_id, category_id, merchant_id, occurred_on, amount_cents)
		VALUES (?, ?, ?, (SELECT ?), '2026-09-01', 1)`, vet.ID, f.b, f.byName(f.b, "Food").ID,
		f.exec(`INSERT INTO merchants (user_id, name) VALUES (?, 'Theirs')`, f.b))

	if u := f.undo(f.a, r.ID); u.RestoredExpenseCount != 2 || u.RestoredIncomeEntryCount != 1 {
		t.Fatalf("undo = %+v", u)
	}
	byAmount := map[int64]Expense{}
	for _, x := range f.expenses(f.a, "2026-03") {
		byAmount[x.AmountCents] = x
	}
	got := byAmount[4000]
	if len(byAmount) != 2 || got.ID == vet.ID || got.CategoryID != f.byName(f.a, "Other").ID || got.Merchant.Name != "Vet" {
		t.Fatalf("expenses = %+v", byAmount)
	}
	if x := byAmount[-1000]; x.ID != refund.ID || x.RefundedExpenseID != nil {
		t.Fatalf("refund = %+v", x)
	}
	if es := f.incomes(f.a, "2026-03"); len(es) != 1 || es[0].SourceID != f.src(f.a, "Other").ID {
		t.Fatalf("income = %+v", es)
	}
	if n := f.count(`SELECT count(*) FROM expenses WHERE user_id = ? AND id = ?`, f.b, vet.ID); n != 1 {
		t.Fatal("user B's row was touched")
	}
}

// Applies made before 0009 undo as they did, and can't be restored.
func TestMigrate0009(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrations.FS, "000[1-8]_*.sql")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	for _, n := range names {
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
	res, err := db.Exec(`INSERT INTO template_applies (user_id, year_month) VALUES (?, '2026-03')`, uid)
	if err != nil {
		t.Fatal(err)
	}
	id, _ := res.LastInsertId()
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	mo := Months{DB: db}
	got, err := mo.ListApplies(ctx, uid, "2026-03")
	if err != nil || len(got) != 1 || got[0].Restorable {
		t.Fatalf("applies = %+v, %v", got, err)
	}
	if u, err := mo.Undo(ctx, uid, id); err != nil || u != (UndoResult{}) {
		t.Fatalf("undo = %+v, %v", u, err)
	}
}
