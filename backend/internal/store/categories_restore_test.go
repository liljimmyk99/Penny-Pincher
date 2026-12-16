package store

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestRestoreCategory(t *testing.T) {
	f := newMonthFixture(t)
	ctx := context.Background()
	now := time.Now()
	c := Categories{DB: f.db, Now: func() time.Time { return now }}

	cat, err := c.Create(ctx, f.a, NewCategory{Name: "Pets", Color: ptr("#112233"), IsSaving: true})
	if err != nil {
		t.Fatal(err)
	}
	stays := f.expense(f.a, "2026-04-01", 500, nil)
	edited := f.expense(f.a, "2026-04-02", 600, nil)
	moved := f.expense(f.a, "2026-04-03", 700, nil)
	gone := f.expense(f.a, "2026-04-04", 800, nil)
	f.exec(`UPDATE expenses SET category_id = ? WHERE user_id = ?`, cat.ID, f.a)
	tm := f.newTemplate(f.a, "Month")
	f.expenseItem(f.a, tm.ID, 1)
	f.exec(`UPDATE template_expense_items SET category_id = ? WHERE user_id = ?`, cat.ID, f.a)
	for _, name := range []string{"Kept", "Renamed"} {
		if _, err := (SavedTrends{DB: f.db}).Create(ctx, f.a, NewSavedTrend{
			Name: name, MatchType: "category", CategoryID: &cat.ID, Measure: "count"}); err != nil {
			t.Fatal(err)
		}
	}

	if err := c.Delete(ctx, f.a, cat.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Restore(ctx, f.b, cat.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other user: %v", err)
	}

	// Since the delete: one expense moved elsewhere, one edited, one deleted and
	// its id reused, and a trend took a removed trend's name.
	food := f.byName(f.a, "Food")
	f.exec(`UPDATE expenses SET category_id = ? WHERE id = ?`, food.ID, moved.ID)
	f.exec(`UPDATE expenses SET amount_cents = 999 WHERE id = ?`, edited.ID)
	f.exec(`DELETE FROM expenses WHERE id = ?`, gone.ID)
	reused := f.expense(f.a, "2026-05-01", 100, nil)
	f.exec(`UPDATE expenses SET created_at = '2030-01-01T00:00:00.000Z',
		category_id = (SELECT id FROM categories WHERE user_id = ? AND is_protected = 1) WHERE id = ?`, f.a, reused.ID)
	f.exec(`INSERT INTO saved_trends (user_id, name, match_type, match_text, measure) VALUES (?, 'renamed', 'note', 'x', 'amount')`, f.a)

	blocker, err := c.Create(ctx, f.a, NewCategory{Name: "pets"}) // reuses the old id
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.Restore(ctx, f.a, cat.ID); !errors.Is(err, ErrNameTaken) {
		t.Fatalf("name taken: %v", err)
	}
	if _, err := c.Update(ctx, f.a, blocker.ID, CategoryPatch{Name: ptr("Other pets")}); err != nil {
		t.Fatal(err)
	}

	got, err := c.Restore(ctx, f.a, cat.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "Pets" || *got.Color != "#112233" || !got.IsSaving || got.SortOrder != cat.SortOrder ||
		!got.CreatedAt.Equal(cat.CreatedAt) || got.ID == blocker.ID {
		t.Fatalf("restored = %+v, was %+v", got, cat)
	}
	for _, id := range []int64{stays.ID, edited.ID} {
		if f.count(`SELECT count(*) FROM expenses WHERE id = ? AND category_id = ?`, id, got.ID) != 1 {
			t.Errorf("expense %d not moved back", id)
		}
	}
	if n := f.count(`SELECT count(*) FROM expenses WHERE category_id = ?`, got.ID); n != 2 {
		t.Errorf("restored category has %d expenses", n)
	}
	if f.count(`SELECT count(*) FROM template_expense_items WHERE category_id = ?`, got.ID) != 1 {
		t.Error("template item not moved back")
	}
	if f.count(`SELECT count(*) FROM saved_trends WHERE user_id = ?`, f.a) != 2 ||
		f.count(`SELECT count(*) FROM saved_trends WHERE name = 'Kept' AND category_id = ?`, got.ID) != 1 {
		t.Error("saved trends not restored as expected")
	}
	if _, err := c.Restore(ctx, f.a, cat.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second restore: %v", err)
	}
}

func TestRestoreCategoryExpires(t *testing.T) {
	f := newCatFixture(t)
	ctx := context.Background()
	now := time.Now()
	c := Categories{DB: f.db, Now: func() time.Time { return now }}
	food := f.byName(f.a, "Food")
	if err := c.Delete(ctx, f.a, food.ID); err != nil {
		t.Fatal(err)
	}
	now = now.Add(UndoWindow + time.Second)
	if _, err := c.Restore(ctx, f.a, food.ID); !errors.Is(err, ErrRestoreExpired) {
		t.Fatalf("err = %v", err)
	}
	if n, err := PurgeUndoRecords(ctx, f.db, now); err != nil || n != 1 {
		t.Fatalf("purged %d, %v", n, err)
	}
	if _, err := c.Restore(ctx, f.a, food.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after purge: %v", err)
	}
}
