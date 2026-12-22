package store

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// TestSearchSpeedMultiYear seeds ten years of data (100,000 expenses, 2,000
// income entries) and times the queries a user waits for. It logs the numbers
// (run with -v) and fails only on a gross regression, so a slow CI machine
// does not flake. Result and the index/FTS decision: backend/AGENTS.md.
func TestSearchSpeedMultiYear(t *testing.T) {
	if testing.Short() {
		t.Skip("seeds 100,000 rows")
	}
	f := newMonthFixture(t)
	ctx := context.Background()
	cat := f.byName(f.a, "Food").ID
	src := f.src(f.a, "Other").ID

	tx, err := f.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	var mids []int64
	for i := 0; i < 300; i++ {
		res, err := tx.ExecContext(ctx, `INSERT INTO merchants (user_id, name) VALUES (?, ?)`, f.a, fmt.Sprintf("Merchant %03d", i))
		if err != nil {
			t.Fatal(err)
		}
		id, _ := res.LastInsertId()
		mids = append(mids, id)
	}
	ins, _ := tx.PrepareContext(ctx, `INSERT INTO expenses (user_id, category_id, merchant_id, occurred_on, amount_cents, note)
		VALUES (?, ?, ?, ?, ?, ?)`)
	for i := 0; i < 100000; i++ {
		date := fmt.Sprintf("%04d-%02d-%02d", 2016+i%10, 1+(i/10)%12, 1+(i/120)%28)
		note := ""
		if i%7 == 0 {
			note = fmt.Sprintf("note about item %d", i)
		}
		if _, err := ins.ExecContext(ctx, f.a, cat, mids[i%len(mids)], date, 100+int64(i%5000), nullIf(note)); err != nil {
			t.Fatal(err)
		}
	}
	insInc, _ := tx.PrepareContext(ctx, `INSERT INTO income_entries (user_id, income_source_id, received_on, gross_cents, gross_taxable_cents, net_cents)
		VALUES (?, ?, ?, 10000, 9000, 7000)`)
	for i := 0; i < 2000; i++ {
		if _, err := insInc.ExecContext(ctx, f.a, src, fmt.Sprintf("%04d-%02d-%02d", 2016+i%10, 1+(i/10)%12, 1+(i/120)%28)); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}

	time1 := func(name string, limit time.Duration, fn func()) {
		start := time.Now()
		fn()
		d := time.Since(start)
		t.Logf("%-40s %v", name, d)
		if d > limit {
			t.Errorf("%s took %v, over %v", name, d, limit)
		}
	}
	s := Search{DB: f.db}
	run := func(flt SearchFilter) SearchResult {
		res, err := s.Run(ctx, f.a, flt, Page{Limit: 50})
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	time1("substring q=\"merchant 12\" (first page)", 2*time.Second, func() {
		if r := run(SearchFilter{Q: "merchant 12"}); r.Counts.Expenses == 0 {
			t.Fatalf("counts = %+v", r.Counts)
		}
	})
	time1("substring in notes q=\"item 99\"", 2*time.Second, func() { run(SearchFilter{Q: "item 99"}) })
	time1("year filter only", 2*time.Second, func() { run(SearchFilter{Year: 2020}) })
	time1("year + month + category", 2*time.Second, func() {
		run(SearchFilter{Year: 2020, Month: 5, CategoryID: &cat})
	})
	time1("amount range + q", 2*time.Second, func() {
		lo, hi := int64(1000), int64(2000)
		run(SearchFilter{Q: "merchant", MinAmount: &lo, MaxAmount: &hi})
	})
	time1("no match (full scan)", 2*time.Second, func() { run(SearchFilter{Q: "no such thing"}) })
	time1("bulk preview, filter target of 1k+ rows", 5*time.Second, func() {
		res, err := (BulkEdits{DB: f.db}).Apply(ctx, f.a, BulkTarget{Filter: &SearchFilter{Q: "merchant 12"}},
			BulkChanges{Note: sp("x")}, true, fakeReval)
		if err != nil || res.Matched < 1000 {
			t.Fatalf("preview = %+v, %v", res, err)
		}
	})
}

// nullIf returns nil, stored as NULL, for an empty s, and s otherwise.
func nullIf(s string) any {
	if s == "" {
		return nil
	}
	return s
}
