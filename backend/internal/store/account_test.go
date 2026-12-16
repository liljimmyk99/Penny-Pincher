package store

import (
	"context"
	"errors"
	"testing"
)

func TestDeleteAllData(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	for _, u := range []int64{f.a, f.b} {
		tm := f.newTemplate(u, "Month")
		f.expenseItem(u, tm.ID, 1)
		f.incomeItem(u, tm.ID, 15)
		f.apply(u, "2026-03", tm.ID, ApplyAddMissing)
		orig := f.expense(u, "2026-04-01", 500, nil)
		f.expense(u, "2026-04-02", -100, &orig.ID)
		if _, err := (SavedTrends{DB: f.db}).Create(ctx, u, NewSavedTrend{
			Name: "Rent", MatchType: "merchant", MerchantID: &orig.Merchant.ID, Measure: "amount"}); err != nil {
			t.Fatal(err)
		}
		f.exec(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'old.xlsx', 'completed')`, u)
		f.exec(`INSERT INTO undo_records (user_id, kind, target_id, payload, created_at) VALUES (?, 'x', 1, '{}', '')`, u)
	}
	// A deleted template waiting for undo goes too.
	hidden := f.newTemplate(f.a, "Hidden")
	if err := f.tp.Delete(ctx, f.a, hidden.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := (UserPreferences{DB: f.db}).Update(ctx, f.a, PreferencesPatch{WeekStart: ptr("monday")}); err != nil {
		t.Fatal(err)
	}
	f.exec(`INSERT INTO sessions (user_id, token_hash) VALUES (?, x'01')`, f.a)
	catsBefore := f.names(f.a)
	srcsBefore := f.srcNames(f.a)

	c, err := DeleteAllData(ctx, f.db, f.a)
	if err != nil {
		t.Fatal(err)
	}
	// 2 template copies + the expense and refund; 1 income copy; seeded + Month.
	if c.Expenses != 3 || c.IncomeEntries != 1 || c.Templates != 2 || c.Merchants != 2 || c.SavedTrends != 1 || c.Imports != 1 {
		t.Fatalf("counts = %+v", c)
	}
	for _, table := range []string{"expenses", "income_entries", "templates", "template_expense_items",
		"template_income_items", "template_applies", "merchants", "saved_trends", "imports", "undo_records"} {
		if n := f.count(`SELECT count(*) FROM `+table+` WHERE user_id = ?`, f.a); n != 0 {
			t.Errorf("%s: %d rows left for A", table, n)
		}
		if n := f.count(`SELECT count(*) FROM `+table+` WHERE user_id = ?`, f.b); n == 0 {
			t.Errorf("%s: B's rows were deleted", table)
		}
	}
	// The login, sessions, categories, sources and preferences stay.
	if f.names(f.a) != catsBefore || f.srcNames(f.a) != srcsBefore {
		t.Fatalf("categories or sources changed: %s / %s", f.names(f.a), f.srcNames(f.a))
	}
	if n := f.count(`SELECT count(*) FROM sessions WHERE user_id = ?`, f.a); n != 1 {
		t.Fatalf("sessions = %d", n)
	}
	if p, _ := (UserPreferences{DB: f.db}).Get(ctx, f.a); p.WeekStart != "monday" {
		t.Fatalf("preferences = %+v", p)
	}
	if _, err := FindUserByID(ctx, f.db, f.a); err != nil {
		t.Fatal(err)
	}
	// A fresh template after that becomes the default.
	if tm := f.newTemplate(f.a, "Again"); !tm.IsDefault {
		t.Fatalf("new template = %+v", tm)
	}
}

func TestDeleteAllDataRefusedWhileImportRuns(t *testing.T) {
	f := newMonthFixture(t)
	f.exec(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'big.xlsx', 'running')`, f.a)
	f.expense(f.a, "2026-04-01", 500, nil)
	if _, err := DeleteAllData(context.Background(), f.db, f.a); !errors.Is(err, ErrImportInProgress) {
		t.Fatalf("err = %v", err)
	}
	if n := f.count(`SELECT count(*) FROM expenses WHERE user_id = ?`, f.a); n != 1 {
		t.Fatalf("expenses = %d", n)
	}
}
