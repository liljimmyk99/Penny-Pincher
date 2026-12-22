package store

import (
	"context"
	"database/sql"
	"io/fs"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// delete runs Delete on t as user (a preview when dry is set), failing the test on an error.
func (f *bulkFixture) delete(user int64, t BulkTarget, dry bool) BulkResult {
	f.t.Helper()
	res, err := f.edits().Delete(context.Background(), user, t, dry)
	if err != nil {
		f.t.Fatal(err)
	}
	return res
}

// undoBatch undoes user's batch id, failing the test on an error.
func (f *bulkFixture) undoBatch(user, id int64) BulkUndoResult {
	f.t.Helper()
	r, err := f.edits().Undo(context.Background(), user, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return r
}

// row is every column of one entry, as text. id is looked up in table, whoever owns it; a missing
// entry gives "".
func (f *bulkFixture) row(table string, id int64) string {
	f.t.Helper()
	cols := `json_array(user_id, category_id, merchant_id, occurred_on, amount_cents, note, refunded_expense_id,
		confirmed, template_apply_id, import_id, created_at, updated_at)`
	if table == "income_entries" {
		cols = `json_array(user_id, income_source_id, received_on, gross_cents, gross_taxable_cents, net_cents,
			note, confirmed, template_apply_id, import_id, created_at, updated_at)`
	}
	var s string
	if err := f.db.QueryRow(`SELECT `+cols+` FROM `+table+` WHERE id = ?`, id).Scan(&s); err != nil && err != sql.ErrNoRows {
		f.t.Fatal(err)
	}
	return s
}

// sql runs query with args and returns the last inserted id, failing the test on an error.
func (f *bulkFixture) sql(query string, args ...any) int64 {
	f.t.Helper()
	res, err := f.db.Exec(query, args...)
	if err != nil {
		f.t.Fatal(err)
	}
	id, _ := res.LastInsertId()
	return id
}

// refund creates an expense for user a dated 2025-04-01. amount is in cents, negative for a refund,
// and of is the expense it refunds, or nil.
func (f *bulkFixture) refund(amount int64, of *int64) Expense {
	f.t.Helper()
	x, err := f.x.Create(context.Background(), f.a, NewExpense{Date: "2025-04-01", AmountCents: amount,
		CategoryID: f.byName(f.a, "Food").ID, MerchantName: "Shop", RefundedExpenseID: of, Confirmed: true})
	if err != nil {
		f.t.Fatal(err)
	}
	return x
}

func TestBulkDeleteRoundTrip(t *testing.T) {
	f := newBulkFixture(t)
	ctx := context.Background()
	imp := f.sql(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'x.xlsx', 'completed')`, f.a)
	apply := f.sql(`INSERT INTO template_applies (user_id, year_month) VALUES (?, '2024-03')`, f.a)
	f.sql(`UPDATE expenses SET import_id = ?, template_apply_id = ?, confirmed = 0 WHERE id = ?`, imp, apply, f.e1.ID)
	outside, inside := f.refund(-100, &f.e1.ID), f.refund(-200, &f.e1.ID)
	target := BulkTarget{ExpenseIDs: []int64{f.e1.ID, inside.ID}, IncomeIDs: []int64{f.i1.ID}}
	before := []string{f.row("expenses", f.e1.ID), f.row("expenses", inside.ID), f.row("income_entries", f.i1.ID)}

	pre := f.delete(f.a, target, true)
	d := pre.Deletion
	if pre.Matched != 3 || pre.Batch != nil || d.ExpenseCount != 1 || d.ExpenseCents != 1250 || d.RefundCount != 1 ||
		d.RefundCents != -200 || d.IncomeCount != 1 || d.Net == 0 || d.UnlinkedRefunds != 1 || len(d.Items) != 3 {
		t.Fatalf("preview = %+v %+v", pre, d)
	}
	if f.row("expenses", f.e1.ID) != before[0] || len(pre.History.Items) != 0 {
		t.Fatal("the preview wrote")
	}

	res := f.delete(f.a, target, false)
	if res.Changed != 3 || res.Batch == nil || res.Batch.Action != BulkActionDelete || res.Batch.EntriesChanged != 3 {
		t.Fatalf("delete = %+v", res)
	}
	if f.row("expenses", f.e1.ID) != "" || f.row("income_entries", f.i1.ID) != "" ||
		f.expense(f.a, outside.ID).RefundedExpenseID != nil {
		t.Fatal("not deleted and unlinked")
	}
	if _, err := f.edits().Undo(ctx, f.b, res.Batch.ID); err != ErrNotFound {
		t.Fatalf("another user's undo = %v", err)
	}
	if r := f.undoBatch(f.a, res.Batch.ID); r.Restored != 3 || r.Skipped != 0 {
		t.Fatalf("undo = %+v", r)
	}
	after := []string{f.row("expenses", f.e1.ID), f.row("expenses", inside.ID), f.row("income_entries", f.i1.ID)}
	for i := range before {
		if after[i] != before[i] {
			t.Fatalf("row %d = %s, want %s", i, after[i], before[i])
		}
	}
	if x := f.expense(f.a, outside.ID); x.RefundedExpenseID == nil || *x.RefundedExpenseID != f.e1.ID {
		t.Fatal("refund not relinked")
	}

	// Redo keeps what changed since, so a second undo loses nothing.
	f.sql(`UPDATE expenses SET note = 'later' WHERE id = ?`, f.e1.ID)
	if r, err := f.edits().Redo(ctx, f.a, res.Batch.ID); err != nil || r.Restored != 3 {
		t.Fatalf("redo = %+v, %v", r, err)
	}
	f.undoBatch(f.a, res.Batch.ID)
	if n := f.expense(f.a, f.e1.ID).Note; n == nil || *n != "later" {
		t.Fatal("redo lost a change")
	}
	// Undoing the import still removes what it added.
	if _, err := (Imports{DB: f.db}).DeleteEntries(ctx, f.a, imp); err != nil || f.row("expenses", f.e1.ID) != "" {
		t.Fatalf("import undo: %v", err)
	}
	// A new delete clears redo.
	f.delete(f.a, expIDs(f.e2), false)
	h, err := f.edits().List(ctx, f.a)
	if err != nil || h.CanRedo {
		t.Fatalf("history = %+v, %v", h, err)
	}
	if _, err := DeleteAllData(ctx, f.db, f.a); err != nil {
		t.Fatal(err)
	}
}

// A rolled-back import's rows stay gone; a missing apply is dropped.
func TestBulkDeleteUndoAfterRollback(t *testing.T) {
	f := newBulkFixture(t)
	imp := f.sql(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'x.xlsx', 'completed')`, f.a)
	apply := f.sql(`INSERT INTO template_applies (user_id, year_month) VALUES (?, '2024-03')`, f.a)
	f.sql(`UPDATE expenses SET import_id = ? WHERE id = ?`, imp, f.e1.ID)
	f.sql(`UPDATE expenses SET template_apply_id = ? WHERE id = ?`, apply, f.e2.ID)
	res := f.delete(f.a, expIDs(f.e1, f.e2), false)
	f.sql(`UPDATE imports SET status = 'undone' WHERE id = ?`, imp)
	f.sql(`DELETE FROM template_applies WHERE id = ?`, apply)
	if r := f.undoBatch(f.a, res.Batch.ID); r.Restored != 1 || r.Skipped != 1 {
		t.Fatalf("undo = %+v", r)
	}
	if f.row("expenses", f.e2.ID) == "" {
		t.Fatal("not restored")
	}
}

// Ids freed by a delete get reused: restored rows move to new ids, and older
// batches follow them without touching the rows that took the old ids.
func TestBulkDeleteIDReuse(t *testing.T) {
	f := newBulkFixture(t)
	orig := f.refund(1000, nil)
	ref := f.refund(-300, &orig.ID)

	edit := f.apply(f.a, expIDs(orig), BulkChanges{Note: sp("edited")}, false)
	delRefund := f.delete(f.a, expIDs(ref), false) // older batch referring to orig
	del := f.delete(f.a, expIDs(orig), false)
	// Another user's rows take both freed ids.
	for _, id := range []int64{orig.ID, ref.ID} {
		f.sql(`INSERT INTO expenses (id, user_id, category_id, merchant_id, occurred_on, amount_cents, note, created_at)
			SELECT ?, user_id, category_id, merchant_id, occurred_on, 7, 'theirs', '2030-01-01T00:00:00.000Z'
			FROM expenses WHERE id = ?`, id, f.eB.ID)
	}
	theirs := f.row("expenses", orig.ID)

	f.undoBatch(f.a, del.Batch.ID)
	f.undoBatch(f.a, delRefund.Batch.ID)
	var newID, refID int64
	if err := f.db.QueryRow(`SELECT id FROM expenses WHERE user_id = ? AND note = 'edited'`, f.a).Scan(&newID); err != nil {
		t.Fatal(err)
	}
	if err := f.db.QueryRow(`SELECT id FROM expenses WHERE user_id = ? AND refunded_expense_id = ?`,
		f.a, newID).Scan(&refID); err != nil || newID == orig.ID {
		t.Fatalf("refund not relinked to %d: %v", newID, err)
	}
	if r := f.undoBatch(f.a, edit.Batch.ID); r.Restored != 1 {
		t.Fatalf("edit undo = %+v", r)
	}
	if n := f.expense(f.a, newID).Note; n != nil || f.row("expenses", orig.ID) != theirs {
		t.Fatal("older batch hit the wrong row")
	}
}

// Without its entry, an older edit batch must not overwrite a row that reused
// the id, including batches stored before 0015.
func TestBulkEditUndoIgnoresReusedID(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	old := fstest.MapFS{}
	names, _ := fs.Glob(migrations.FS, "*.sql")
	for _, n := range names {
		if n < "0015" {
			b, _ := migrations.FS.ReadFile(n)
			old[n] = &fstest.MapFile{Data: b}
		}
	}
	if err := migrate(ctx, db, old); err != nil {
		t.Fatal(err)
	}
	uid, err := AddUser(ctx, db, NewUser{Username: "old", PasswordHash: "!", Role: RoleMember})
	if err != nil {
		t.Fatal(err)
	}
	run := func(query string, args ...any) int64 {
		t.Helper()
		res, err := db.Exec(query, args...)
		if err != nil {
			t.Fatal(err)
		}
		id, _ := res.LastInsertId()
		return id
	}
	mer := run(`INSERT INTO merchants (user_id, name) VALUES (?, 'M')`, uid)
	add := func(id int64, created string) {
		run(`INSERT INTO expenses (id, user_id, category_id, merchant_id, occurred_on, amount_cents, created_at)
			VALUES (?, ?, (SELECT id FROM categories WHERE user_id = ? AND is_protected = 1), ?, '2024-01-01', 5, ?)`,
			id, uid, uid, mer, created)
	}
	add(1, "2020-01-01T00:00:00.000Z") // still the edited entry
	add(2, "2030-01-01T00:00:00.000Z") // took a freed id after the edit
	edit := run(`INSERT INTO bulk_edits (user_id, entries_changed) VALUES (?, 2)`, uid)
	for _, id := range []int64{1, 2} {
		run(`INSERT INTO bulk_edit_entries (edit_id, user_id, kind, entry_id, before, after)
			SELECT ?, user_id, 'expense', ?, json_object('date', '2023-01-01', 'confirmed', json('true'),
			'category_id', category_id, 'merchant_id', merchant_id, 'amount_cents', 9), '{}' FROM expenses WHERE id = 1`, edit, id)
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	if r, err := (BulkEdits{DB: db}).Undo(ctx, uid, edit); err != nil || r.Restored != 1 || r.Skipped != 1 {
		t.Fatalf("undo = %+v", r)
	}
}
