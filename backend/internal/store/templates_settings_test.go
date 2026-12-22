package store

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

// defaults returns the names of the user's live default templates.
func (f *tmplFixture) defaults(user int64) []string {
	f.t.Helper()
	list, err := f.tp.List(context.Background(), user)
	if err != nil {
		f.t.Fatal(err)
	}
	var out []string
	for _, t := range list {
		if t.IsDefault {
			out = append(out, t.Name)
		}
	}
	return out
}

// wantDefault fails the test unless user's only default template is called name. f is the fixture
// to read with.
func wantDefault(t *testing.T, f *tmplFixture, user int64, name string) {
	t.Helper()
	if d := f.defaults(user); len(d) != 1 || d[0] != name {
		t.Fatalf("defaults = %v, want [%s]", d, name)
	}
}

func TestTemplateDefaultIsExactlyOne(t *testing.T) {
	f := newTmplFixture(t)
	ctx := context.Background()
	// The seeded template is the default; new ones are not.
	wantDefault(t, f, f.a, DefaultTemplateName)
	lean := f.newTemplate(f.a, "Lean")
	if lean.IsDefault {
		t.Fatal("a second template became the default")
	}
	got, err := f.tp.Update(ctx, f.a, lean.ID, nil, true)
	if err != nil || !got.IsDefault {
		t.Fatalf("make default = %+v, %v", got, err)
	}
	wantDefault(t, f, f.a, "Lean")
	wantDefault(t, f, f.b, DefaultTemplateName) // B is untouched
	// Rename and default together, and the B template can't be touched by A.
	got, err = f.tp.Update(ctx, f.a, lean.ID, ptr("Lean month"), true)
	if err != nil || got.Name != "Lean month" || !got.IsDefault {
		t.Fatalf("rename + default = %+v, %v", got, err)
	}
	bList, _ := f.tp.List(ctx, f.b)
	if _, err := f.tp.Update(ctx, f.a, bList[0].ID, nil, true); !errors.Is(err, ErrNotFound) {
		t.Fatalf("A on B's template: %v", err)
	}
	if _, err := f.tp.Update(ctx, f.a, lean.ID, nil, false); err == nil {
		t.Fatal("an empty update was accepted")
	}
}

func TestDeleteAndRestoreTemplate(t *testing.T) {
	f := newTmplFixture(t)
	ctx := context.Background()
	now := time.Now()
	f.tp.Now = func() time.Time { return now }
	seeded, _ := f.tp.List(ctx, f.a)
	month := f.newTemplate(f.a, "Month")
	f.expenseItem(f.a, month.ID, 3)
	f.incomeItem(f.a, month.ID, 15)
	if _, err := f.tp.Update(ctx, f.a, month.ID, nil, true); err != nil {
		t.Fatal(err)
	}

	// Deleting the default hides it and promotes the oldest remaining one.
	if err := f.tp.Delete(ctx, f.a, month.ID); err != nil {
		t.Fatal(err)
	}
	wantDefault(t, f, f.a, seeded[0].Name)
	if list, _ := f.tp.List(ctx, f.a); len(list) != 1 {
		t.Fatalf("list after delete = %+v", list)
	}
	if _, err := f.tp.Get(ctx, f.a, month.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get hidden: %v", err)
	}
	if _, err := f.tp.CreateExpenseItem(ctx, f.a, month.ID, NewTemplateExpenseItem{
		CategoryID: f.byName(f.a, "Housing").ID, MerchantName: "X", DayOfMonth: 1, AmountCents: 1}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("add item to hidden: %v", err)
	}
	if _, err := (Months{DB: f.db}).ApplyTemplate(ctx, f.a, "2026-05", month.ID, ApplyAddMissing); !errors.Is(err, ErrNotFound) {
		t.Fatalf("apply hidden: %v", err)
	}
	if err := f.tp.Delete(ctx, f.a, month.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete twice: %v", err)
	}
	// B can't restore it.
	if _, err := f.tp.Restore(ctx, f.b, month.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("B restores A's: %v", err)
	}

	// Restore within the window brings back the items and the default flag.
	now = now.Add(TemplateUndoWindow - time.Second)
	got, err := f.tp.Restore(ctx, f.a, month.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "Month" || !got.IsDefault || len(got.ExpenseItems) != 1 || len(got.IncomeItems) != 1 {
		t.Fatalf("restored = %+v", got)
	}
	wantDefault(t, f, f.a, "Month")
	if _, err := f.tp.Restore(ctx, f.a, month.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("restore a live template: %v", err)
	}

	// A non-default template comes back as it was.
	if err := f.tp.Delete(ctx, f.a, seeded[0].ID); err != nil {
		t.Fatal(err)
	}
	if got, err := f.tp.Restore(ctx, f.a, seeded[0].ID); err != nil || got.IsDefault {
		t.Fatalf("restore non-default = %+v, %v", got, err)
	}
	wantDefault(t, f, f.a, "Month")
}

func TestRestoreTemplateExpiredOrNameReused(t *testing.T) {
	f := newTmplFixture(t)
	ctx := context.Background()
	now := time.Now()
	f.tp.Now = func() time.Time { return now }
	a := f.newTemplate(f.a, "Busy")
	b := f.newTemplate(f.a, "Quiet")
	f.expenseItem(f.a, b.ID, 1)
	if err := f.tp.Delete(ctx, f.a, a.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.tp.Delete(ctx, f.a, b.ID); err != nil {
		t.Fatal(err)
	}
	// The hidden template's name is free to reuse; then it can't come back.
	if _, err := f.tp.Create(ctx, f.a, "busy"); err != nil {
		t.Fatalf("reuse hidden name: %v", err)
	}
	if _, err := f.tp.Restore(ctx, f.a, a.ID); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("restore with name reused: %v", err)
	}
	// Past the window: restore_expired until the purge removes it.
	now = now.Add(TemplateUndoWindow + time.Second)
	if _, err := f.tp.Restore(ctx, f.a, b.ID); !errors.Is(err, ErrRestoreExpired) {
		t.Fatalf("restore after window: %v", err)
	}
	if n, err := f.tp.PurgeDeleted(ctx); err != nil || n != 2 {
		t.Fatalf("purged %d, %v", n, err)
	}
	if n := f.count(`SELECT count(*) FROM template_expense_items WHERE template_id = ?`, b.ID); n != 0 {
		t.Fatalf("%d items left after purge", n)
	}
	if _, err := f.tp.Restore(ctx, f.a, b.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("restore after purge: %v", err)
	}
}

func TestOnlyTemplateDeletedThenNewOneIsDefault(t *testing.T) {
	f := newTmplFixture(t)
	ctx := context.Background()
	seeded, _ := f.tp.List(ctx, f.a)
	if err := f.tp.Delete(ctx, f.a, seeded[0].ID); err != nil {
		t.Fatal(err)
	}
	if d := f.defaults(f.a); len(d) != 0 {
		t.Fatalf("defaults with no templates = %v", d)
	}
	// With no default, a new template (or one saved from a month) becomes it.
	if tm := f.newTemplate(f.a, "Fresh"); !tm.IsDefault {
		t.Fatalf("new template = %+v", tm)
	}
	// Restoring the old default takes the flag back.
	if got, err := f.tp.Restore(ctx, f.a, seeded[0].ID); err != nil || !got.IsDefault {
		t.Fatalf("restore = %+v, %v", got, err)
	}
	wantDefault(t, f, f.a, DefaultTemplateName)
}

// 0005 makes each user's oldest template their default and keeps every item.
func TestMigrate0005DefaultsAndKeepsItems(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	old := fstest.MapFS{}
	for _, n := range []string{"0001_init.sql", "0002_imports.sql", "0003_username_password_auth.sql", "0004_user_preferences.sql"} {
		b, err := migrations.FS.ReadFile(n)
		if err != nil {
			t.Fatal(err)
		}
		old[n] = &fstest.MapFile{Data: b}
	}
	if err := migrate(ctx, db, old); err != nil {
		t.Fatal(err)
	}
	res, _ := db.Exec(`INSERT INTO users (username, password_hash) VALUES ('old', 'h')`)
	uid, _ := res.LastInsertId()
	mustExec := func(q string, args ...any) int64 {
		t.Helper()
		r, err := db.Exec(q, args...)
		if err != nil {
			t.Fatal(err)
		}
		id, _ := r.LastInsertId()
		return id
	}
	second := mustExec(`INSERT INTO templates (user_id, name, created_at) VALUES (?, 'Second', '2026-02-01T00:00:00.000Z')`, uid)
	first := mustExec(`INSERT INTO templates (user_id, name, created_at) VALUES (?, 'First', '2026-01-01T00:00:00.000Z')`, uid)
	cat := mustExec(`INSERT INTO categories (user_id, name) VALUES (?, 'Food')`, uid)
	mer := mustExec(`INSERT INTO merchants (user_id, name) VALUES (?, 'Shop')`, uid)
	mustExec(`INSERT INTO template_expense_items (template_id, user_id, category_id, merchant_id, day_of_month, amount_cents)
		VALUES (?, ?, ?, ?, 1, 100)`, second, uid, cat, mer)
	mustExec(`INSERT INTO template_applies (user_id, template_id, year_month) VALUES (?, ?, '2026-03')`, uid, first)

	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	tp := Templates{DB: db}
	list, err := tp.List(ctx, uid)
	if err != nil || len(list) != 2 || list[0].Name != "First" || !list[0].IsDefault || list[1].IsDefault || list[1].ExpenseItemCount != 1 {
		t.Fatalf("templates after 0005 = %+v, %v", list, err)
	}
	var applies int
	if err := db.QueryRow(`SELECT count(*) FROM template_applies WHERE template_id = ?`, first).Scan(&applies); err != nil || applies != 1 {
		t.Fatalf("applies = %d, %v", applies, err)
	}
	// The partial unique indexes hold.
	if _, err := db.Exec(`INSERT INTO templates (user_id, name) VALUES (?, 'first')`, uid); err == nil {
		t.Fatal("duplicate live name accepted")
	}
	if _, err := db.Exec(`UPDATE templates SET is_default = 1 WHERE id = ?`, second); err == nil {
		t.Fatal("a second default accepted")
	}
}
