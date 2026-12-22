package http

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/oapi-codegen/nullable"
	"github.com/xuri/excelize/v2"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/importrun"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// reviewFile has: row 2 a typo of a stored merchant, row 3 an unknown category,
// rows 4 and 5 identical, row 6 the last day of January, row 7 mid-February in
// a leap year; and one income row.
func reviewFile(t *testing.T) []byte {
	return xlsx(t,
		[][]any{
			{"2019-03-05", "Food", "Chick fil a", "12.50", "lunch"},
			{"2019-03-06", "Nope", "Shop", "5"},
			{"2019-03-07", "Food", "Shop", "8"},
			{"2019-03-07", "Food", "Shop", "8"},
			{"2020-01-31", "Food", "Cafe", "3"},
			{"2020-02-10", "Food", "Cafe", "4"},
		},
		[][]any{{"2020-01-31", "Other", "1000", "900", "700"}})
}

// storedMerchant stores a merchant called name for the member by adding an expense for it.
func (a *testAPI) storedMerchant(name string) {
	a.t.Helper()
	uid := a.memberID()
	var cat int64
	a.db.QueryRow(`SELECT id FROM categories WHERE user_id = ? AND name = 'Food'`, uid).Scan(&cat)
	if _, err := (store.Expenses{DB: a.db}).Create(context.Background(), uid, store.NewExpense{
		Date: "2018-01-01", AmountCents: 100, CategoryID: cat, MerchantName: name, Confirmed: true,
	}); err != nil {
		a.t.Fatal(err)
	}
}

type rowsPage struct {
	Items    []api.ImportReviewRow `json:"items"`
	Page     int                   `json:"page"`
	PageSize int                   `json:"page_size"`
	Total    int                   `json:"total"`
}

// rows returns the page of import id's rows for query, which is empty or starts with "?", as
// token's user.
func (a *testAPI) rows(token, id, query string) rowsPage {
	a.t.Helper()
	rec := a.call("GET", "/v1/imports/"+id+"/rows"+query, token, "")
	if rec.Code != 200 {
		a.t.Fatalf("rows%s = %d %s", query, rec.Code, rec.Body)
	}
	var p rowsPage
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
		a.t.Fatal(err)
	}
	return p
}

// row returns row n of sheet in the member's import id, failing the test when there is none.
func (a *testAPI) row(id string, sheet string, n int) api.ImportReviewRow {
	a.t.Helper()
	for _, r := range a.rows(tokMember, id, "?sheet="+sheet+"&page_size=200").Items {
		if r.RowNumber == n {
			return r
		}
	}
	a.t.Fatalf("no %s row %d", sheet, n)
	return api.ImportReviewRow{}
}

// action posts body to path under the member's import id and returns the result, failing the test
// unless it succeeds.
func (a *testAPI) action(path, id, body string) api.ImportEditResult {
	a.t.Helper()
	rec := a.call("POST", "/v1/imports/"+id+path, tokMember, body)
	if rec.Code != 200 {
		a.t.Fatalf("POST %s = %d %s", path, rec.Code, rec.Body)
	}
	var r api.ImportEditResult
	if err := json.Unmarshal(rec.Body.Bytes(), &r); err != nil {
		a.t.Fatal(err)
	}
	return r
}

// ref returns a JSON target naming these rows of sheet.
func ref(sheet string, rows ...int) string {
	s := ""
	for i, r := range rows {
		if i > 0 {
			s += ","
		}
		s += fmt.Sprintf(`{"sheet":%q,"row_number":%d}`, sheet, r)
	}
	return `{"rows":[` + s + `]}`
}

// edit applies the JSON changes to the JSON target in the member's import id.
func (a *testAPI) edit(id, target, changes string) api.ImportEditResult {
	return a.action("/rows/edit", id, `{"target":`+target+`,"changes":`+changes+`}`)
}

// dateOf returns r's date as YYYY-MM-DD.
func dateOf(r api.ImportReviewRow) string {
	d, _ := r.Date.Get()
	return d.Format("2006-01-02")
}

// nstr returns n's value, or "" when it is null.
func nstr(n nullable.Nullable[string]) string { v, _ := n.Get(); return v }

func TestImportReviewListFiltersPagingAndWarnings(t *testing.T) {
	a := newTestAPI(t)
	a.storedMerchant("Chick-fil-A")
	a.storedMerchant("Cafe")
	// An entry already in the app that rows 4 and 5's twin... a hand entry that
	// matches row 6.
	uid := a.memberID()
	var cat int64
	a.db.QueryRow(`SELECT id FROM categories WHERE user_id = ? AND name = 'Food'`, uid).Scan(&cat)
	if _, err := (store.Expenses{DB: a.db}).Create(context.Background(), uid, store.NewExpense{
		Date: "2020-01-31", AmountCents: 300, CategoryID: cat, MerchantName: "cafe", Confirmed: true,
	}); err != nil {
		t.Fatal(err)
	}
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))

	all := a.rows(tokMember, imp.Id, "")
	if all.Total != 7 || len(all.Items) != 7 || all.Page != 1 || all.PageSize != 100 {
		t.Fatalf("all = %+v", all)
	}
	if all.Items[0].Sheet != "expenses" || all.Items[6].Sheet != "income" || all.Items[0].RowNumber != 2 {
		t.Fatalf("order = %+v", all.Items)
	}

	r2, r3 := all.Items[0], all.Items[1]
	if r2.Status != "ready" || r2.MerchantMatch.Kind != "similar" || len(r2.MerchantMatch.Similar) != 1 || r2.MerchantMatch.Similar[0] != "Chick-fil-A" {
		t.Fatalf("row 2 = %+v", r2)
	}
	if r3.Status != "problem" || len(r3.Issues) != 1 || r3.Issues[0].Code != api.UnknownCategory {
		t.Fatalf("row 3 = %+v", r3)
	}
	if all.Items[4].MerchantMatch.Kind != "exact" { // "Cafe"
		t.Fatalf("row 6 match = %+v", all.Items[4].MerchantMatch)
	}
	if all.Items[2].MerchantMatch.Kind != "new" || len(all.Items[2].MerchantMatch.Similar) != 0 {
		t.Fatalf("row 4 match = %+v", all.Items[2].MerchantMatch)
	}
	dup := map[int]bool{}
	for _, r := range all.Items {
		if r.PossibleDuplicate {
			dup[r.RowNumber] = true
		}
	}
	if len(dup) != 3 || !dup[4] || !dup[5] || !dup[6] { // twins, and the one matching the entry in the app
		t.Fatalf("duplicates = %v", dup)
	}
	if all.Items[6].MerchantMatch.Kind != "new" {
		t.Fatalf("income match = %+v", all.Items[6].MerchantMatch)
	}

	for q, want := range map[string]int{
		"?sheet=income": 1, "?sheet=expenses": 6, "?year=2019": 4, "?year=2020&month=1": 2, "?month=3": 4,
		"?status=problem": 1, "?status=ready": 6, "?status=skipped": 0, "?q=chick": 1, "?q=LUNCH": 1,
		"?q=%25": 0, // a literal percent sign matches nothing
	} {
		if got := a.rows(tokMember, imp.Id, q); got.Total != want || len(got.Items) != want {
			t.Errorf("%s: total %d items %d, want %d", q, got.Total, len(got.Items), want)
		}
	}
	p2 := a.rows(tokMember, imp.Id, "?page=2&page_size=3")
	if p2.Total != 7 || len(p2.Items) != 3 || p2.Items[0].RowNumber != 5 || p2.Page != 2 || p2.PageSize != 3 {
		t.Fatalf("page 2 = %+v", p2)
	}
	for _, q := range []string{"?page=0", "?page_size=201", "?month=13", "?status=bogus", "?sheet=bogus"} {
		if rec := a.call("GET", "/v1/imports/"+imp.Id+"/rows"+q, tokMember, ""); rec.Code != 400 {
			t.Errorf("%s = %d, want 400", q, rec.Code)
		}
	}
}

func TestImportReviewEditExplicitRowsChangesOnlyFilledFields(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	before := a.row(imp.Id, "expenses", 4)
	res := a.edit(imp.Id, ref("expenses", 4, 5), `{"note":"split"}`)
	if res.Matched != 2 || res.Changed != 2 || res.Unchanged != 0 || res.StillWithProblems != 0 || !res.History.CanUndo {
		t.Fatalf("result = %+v", res)
	}
	got := a.row(imp.Id, "expenses", 4)
	if nstr(got.Note) != "split" || !got.Edited || nstr(got.Merchant) != nstr(before.Merchant) ||
		nstr(got.Category) != nstr(before.Category) || dateOf(got) != dateOf(before) {
		t.Fatalf("row 4 = %+v", got)
	}
	am, _ := got.AmountCents.Get()
	if am != 800 {
		t.Fatalf("amount = %d", am)
	}
	if other := a.row(imp.Id, "expenses", 6); other.Edited || !other.Note.IsNull() {
		t.Fatalf("untouched row changed: %+v", other)
	}
	// Setting what is already there changes nothing and adds no step.
	again := a.edit(imp.Id, ref("expenses", 4), `{"note":"split"}`)
	if again.Changed != 0 || again.Unchanged != 1 || len(again.History.Items) != 1 {
		t.Fatalf("again = %+v", again)
	}
	// An empty note clears it.
	a.edit(imp.Id, ref("expenses", 4), `{"note":""}`)
	if n := a.row(imp.Id, "expenses", 4); !n.Note.IsNull() || n.Edited {
		t.Fatalf("cleared = %+v", n)
	}
}

func TestImportReviewEditByFilter(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	res := a.edit(imp.Id, `{"filter":{"sheet":"expenses","year":2020}}`, `{"merchant":"Corner"}`)
	if res.Matched != 2 || res.Changed != 2 {
		t.Fatalf("result = %+v", res)
	}
	for _, n := range []int{6, 7} {
		if m := nstr(a.row(imp.Id, "expenses", n).Merchant); m != "Corner" {
			t.Fatalf("row %d merchant = %q", n, m)
		}
	}
	if m := nstr(a.row(imp.Id, "expenses", 4).Merchant); m != "Shop" {
		t.Fatalf("row 4 merchant = %q", m)
	}
	// "All matching" can fix the problem rows too: status filter + category.
	fix := a.edit(imp.Id, `{"filter":{"sheet":"expenses","status":"problem"}}`, `{"category":"food"}`)
	if fix.Changed != 1 || fix.StillWithProblems != 0 || fix.Import.RowsReady != 7 || fix.Import.RowsWithProblems != 0 {
		t.Fatalf("fix = %+v", fix)
	}
	if c := nstr(a.row(imp.Id, "expenses", 3).Category); c != "Food" {
		t.Fatalf("category = %q (want the stored spelling)", c)
	}
}

func TestImportReviewTargetAndChangeRules(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	path := "/v1/imports/" + imp.Id + "/rows/edit"
	bad := func(body string) {
		t.Helper()
		wantError(t, a.call("POST", path, tokMember, body), 400, api.ErrorErrorCodeInvalidRequest)
	}
	mixed := `{"rows":[{"sheet":"expenses","row_number":2},{"sheet":"income","row_number":2}]}`
	bad(`{"target":` + mixed + `,"changes":{"note":"x"}}`)
	bad(`{"target":{"filter":{"year":2019}},"changes":{"note":"x"}}`) // no sheet
	bad(`{"target":{},"changes":{"note":"x"}}`)
	bad(`{"target":{"rows":[{"sheet":"expenses","row_number":2}],"filter":{"sheet":"expenses"}},"changes":{"note":"x"}}`)
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{}}`)
	bad(`{"target":` + ref("expenses", 99) + `,"changes":{"note":"x"}}`)             // not a row
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{"source":"Other"}}`)        // income field
	bad(`{"target":` + ref("income", 2) + `,"changes":{"merchant":"x"}}`)            // expense field
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{"category":"Nowhere"}}`)    // unknown category
	bad(`{"target":` + ref("income", 2) + `,"changes":{"source":"Nowhere"}}`)        // unknown source
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{"date":{"mode":"exact"}}}`) // no date
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{"date":{"mode":"exact","date":"2019-02-30"}}}`)
	bad(`{"target":` + ref("expenses", 2) + `,"changes":{"date":{"mode":"day_of_month","day":0}}}`)
	if a.count("import_edits") != 0 {
		t.Fatal("a refused request left history")
	}
	// More than 1000 rows.
	var rows bytes.Buffer
	rows.WriteString(`{"rows":[`)
	for i := 0; i < 1001; i++ {
		if i > 0 {
			rows.WriteString(",")
		}
		rows.WriteString(`{"sheet":"expenses","row_number":2}`)
	}
	rows.WriteString(`]}`)
	bad(`{"target":` + rows.String() + `,"changes":{"note":"x"}}`)
}

func TestImportReviewDateModes(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	a.edit(imp.Id, ref("expenses", 6, 7), `{"date":{"mode":"day_of_month","day":31}}`)
	if d := dateOf(a.row(imp.Id, "expenses", 6)); d != "2020-01-31" { // already the 31st
		t.Fatalf("row 6 = %s", d)
	}
	if d := dateOf(a.row(imp.Id, "expenses", 7)); d != "2020-02-29" { // leap February, clamped
		t.Fatalf("row 7 = %s", d)
	}
	a.edit(imp.Id, ref("expenses", 2), `{"date":{"mode":"day_of_month","day":1}}`)
	if d := dateOf(a.row(imp.Id, "expenses", 2)); d != "2019-03-01" {
		t.Fatalf("row 2 = %s", d)
	}
	a.edit(imp.Id, ref("expenses", 2), `{"date":{"mode":"exact","date":"2021-05-06"}}`)
	if d := dateOf(a.row(imp.Id, "expenses", 2)); d != "2021-05-06" {
		t.Fatalf("row 2 = %s", d)
	}
	// A row with no readable date has no month to put a day in.
	bad := a.uploadOK(tokMember, "b.xlsx", xlsx(t, [][]any{{"not a date", "Food", "Shop", "1"}}, nil))
	res := a.edit(bad.Id, ref("expenses", 2), `{"date":{"mode":"day_of_month","day":5}}`)
	if res.Changed != 0 || res.Unchanged != 1 {
		t.Fatalf("result = %+v", res)
	}
	// An exact date fixes it.
	res = a.edit(bad.Id, ref("expenses", 2), `{"date":{"mode":"exact","date":"2019-01-02"}}`)
	if res.Changed != 1 || res.StillWithProblems != 0 {
		t.Fatalf("result = %+v", res)
	}
}

func TestImportReviewEditCanBreakARow(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	res := a.edit(imp.Id, ref("expenses", 4), `{"amount_cents":0}`)
	if res.Changed != 1 || res.StillWithProblems != 1 || res.Import.RowsReady != 5 || res.Import.RowsWithProblems != 2 {
		t.Fatalf("result = %+v", res)
	}
	r := a.row(imp.Id, "expenses", 4)
	if r.Status != "problem" || len(r.Issues) != 1 || r.Issues[0].Code != api.ZeroAmount {
		t.Fatalf("row = %+v", r)
	}
	// Refund amounts are fine, and integer cents round-trip exactly.
	a.edit(imp.Id, ref("expenses", 4), `{"amount_cents":-1205}`)
	if am, _ := a.row(imp.Id, "expenses", 4).AmountCents.Get(); am != -1205 {
		t.Fatalf("amount = %d", am)
	}
	// Income rules still apply: taxable cannot exceed gross.
	r2 := a.edit(imp.Id, ref("income", 2), `{"gross_taxable_cents":200000}`)
	if r2.StillWithProblems != 1 {
		t.Fatalf("income = %+v", r2)
	}
	a.edit(imp.Id, ref("income", 2), `{"gross_cents":250000,"gross_taxable_cents":200000,"net_cents":150000}`)
	inc := a.row(imp.Id, "income", 2)
	if g, _ := inc.GrossCents.Get(); inc.Status != "ready" || g != 250000 {
		t.Fatalf("income = %+v", inc)
	}
}

func TestImportReviewFixedRowsLeaveProblemsDownload(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	problems := func() int {
		rec := a.call("GET", "/v1/imports/"+imp.Id+"/problems", tokMember, "")
		f, err := excelize.OpenReader(bytes.NewReader(rec.Body.Bytes()))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		rows, _ := f.GetRows("Expenses")
		return len(rows) - 1
	}
	if problems() != 1 {
		t.Fatalf("problems = %d", problems())
	}
	a.edit(imp.Id, ref("expenses", 3), `{"category":"Food"}`)
	if problems() != 0 {
		t.Fatalf("problems after fix = %d", problems())
	}
	// Breaking a ready row adds it, with the edited value.
	a.edit(imp.Id, ref("expenses", 4), `{"amount_cents":0}`)
	if problems() != 1 {
		t.Fatalf("problems after break = %d", problems())
	}
	// Skipped ready rows are not in it; a skipped problem row still is.
	a.action("/rows/skip", imp.Id, `{"target":`+ref("expenses", 2)+`}`)
	if problems() != 1 {
		t.Fatalf("problems after skipping a ready row = %d", problems())
	}
}

func TestImportReviewSkipRestoreAndRunSkipsRows(t *testing.T) {
	a := runnerAPI(t, importrun.Options{BatchSize: 2})
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	res := a.action("/rows/skip", imp.Id, `{"target":{"filter":{"sheet":"expenses","month":3,"status":"ready"}}}`)
	if res.Matched != 3 || res.Changed != 3 || res.Import.RowsSkipped != 3 || res.Import.RowsReady != 3 || res.Import.RowsWithProblems != 1 {
		t.Fatalf("skip = %+v", res)
	}
	if r := a.row(imp.Id, "expenses", 2); r.Status != "skipped" {
		t.Fatalf("status = %s", r.Status)
	}
	if got := a.rows(tokMember, imp.Id, "?status=skipped"); got.Total != 3 {
		t.Fatalf("skipped = %d", got.Total)
	}
	again := a.action("/rows/skip", imp.Id, `{"target":`+ref("expenses", 2)+`}`)
	if again.Changed != 0 || again.Unchanged != 1 {
		t.Fatalf("skip twice = %+v", again)
	}
	// Skipped rows leave the year table and the summary figures.
	cur := a.importJSON(a.call("GET", "/v1/imports/"+imp.Id, tokMember, ""), 200)
	if cur.RowsReady != 3 || cur.RowsSkipped != 3 || len(cur.Years) != 2 || cur.Years[0].ExpenseRows != 0 {
		t.Fatalf("import = %+v years %+v", cur, cur.Years)
	}
	back := a.action("/rows/restore", imp.Id, `{"target":`+ref("expenses", 4)+`}`)
	if back.Changed != 1 || back.Import.RowsReady != 4 || back.Import.RowsSkipped != 2 {
		t.Fatalf("restore = %+v", back)
	}
	a.importJSON(a.call("POST", "/v1/imports/"+imp.Id+"/start", tokMember, ""), 202)
	done := a.waitStatus(tokMember, imp.Id, "completed")
	// 3 ready rows left from the filter-skip (rows 6 and 7, income) plus restored row 4.
	if done.EntriesImported != 4 || a.count("expenses") != 3 || a.count("income_entries") != 1 {
		t.Fatalf("done = %+v expenses %d income %d", done, a.count("expenses"), a.count("income_entries"))
	}
	if a.count("import_edits") != 0 || a.count("import_edit_rows") != 0 {
		t.Fatal("starting kept the history")
	}
	wantError(t, a.call("POST", "/v1/imports/"+imp.Id+"/rows/skip", tokMember, `{"target":`+ref("expenses", 2)+`}`), 409, api.ErrorErrorCodeImportWrongStatus)
}

func TestImportReviewRevert(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	orig := a.row(imp.Id, "expenses", 3)
	a.edit(imp.Id, ref("expenses", 3, 4), `{"category":"Housing","merchant":"Changed","amount_cents":999}`)
	a.action("/rows/skip", imp.Id, `{"target":`+ref("expenses", 3, 4)+`}`)

	res := a.action("/rows/revert", imp.Id, `{"target":`+ref("expenses", 3, 4, 5)+`}`)
	if res.Matched != 3 || res.Changed != 2 || res.Unchanged != 1 || res.StillWithProblems != 1 { // row 3 is a problem again
		t.Fatalf("revert = %+v", res)
	}
	got := a.row(imp.Id, "expenses", 3)
	if got.Status != "problem" || got.Edited || nstr(got.Category) != "" && nstr(got.Category) == "Housing" || len(got.Issues) != 1 ||
		nstr(got.Merchant) != nstr(orig.Merchant) {
		t.Fatalf("row 3 = %+v, was %+v", got, orig)
	}
	r4 := a.row(imp.Id, "expenses", 4)
	if am, _ := r4.AmountCents.Get(); r4.Status != "ready" || r4.Edited || am != 800 || nstr(r4.Merchant) != "Shop" || nstr(r4.Category) != "Food" {
		t.Fatalf("row 4 = %+v", r4)
	}
	// Revert is one step and undoable.
	a.action("/edits/undo", imp.Id, "")
	if r := a.row(imp.Id, "expenses", 4); r.Status != "skipped" || nstr(r.Merchant) != "Changed" {
		t.Fatalf("after undo = %+v", r)
	}
}

func TestImportReviewUndoRedoOverSeveralSteps(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	note := func(n int) string { return nstr(a.row(imp.Id, "expenses", n).Note) }
	a.edit(imp.Id, ref("expenses", 4), `{"note":"one"}`)
	a.edit(imp.Id, ref("expenses", 4, 5), `{"note":"two"}`)
	a.action("/rows/skip", imp.Id, `{"target":`+ref("expenses", 6)+`}`)

	h := a.action("/edits/undo", imp.Id, "").History
	if len(h.Items) != 3 || !h.Items[0].Undone || h.Items[0].Action != "skip" || !h.CanRedo || !h.CanUndo ||
		h.Items[1].Action != "edit" || h.Items[1].Fields[0] != "note" || h.Items[1].RowsChanged != 2 {
		t.Fatalf("history = %+v", h)
	}
	if a.row(imp.Id, "expenses", 6).Status != "ready" {
		t.Fatal("undo did not restore the skipped row")
	}
	a.action("/edits/undo", imp.Id, "") // step 2
	if note(4) != "one" || note(5) != "" {
		t.Fatalf("notes after 2 undos = %q %q", note(4), note(5))
	}
	// Only one step of redo is kept: the skip can no longer be redone.
	h = a.action("/edits/undo", imp.Id, "").History // step 1
	if note(4) != "" || len(h.Items) != 1 || h.CanUndo {
		t.Fatalf("history = %+v note %q", h, note(4))
	}
	res := a.action("/edits/redo", imp.Id, "")
	if note(4) != "one" || !res.History.CanUndo || res.History.CanRedo || res.Changed != 1 {
		t.Fatalf("redo = %+v note %q", res, note(4))
	}
	wantError(t, a.call("POST", "/v1/imports/"+imp.Id+"/edits/redo", tokMember, ""), 400, api.ErrorErrorCodeInvalidRequest)

	// Undo then redo restores exactly, issues included.
	a.edit(imp.Id, ref("expenses", 4), `{"amount_cents":0}`)
	if a.row(imp.Id, "expenses", 4).Status != "problem" {
		t.Fatal("not a problem")
	}
	a.action("/edits/undo", imp.Id, "")
	if r := a.row(imp.Id, "expenses", 4); r.Status != "ready" || len(r.Issues) != 0 {
		t.Fatalf("undo = %+v", r)
	}
	a.action("/edits/redo", imp.Id, "")
	if r := a.row(imp.Id, "expenses", 4); r.Status != "problem" || len(r.Issues) != 1 {
		t.Fatalf("redo = %+v", r)
	}
	// A new edit clears redo.
	a.action("/edits/undo", imp.Id, "")
	a.edit(imp.Id, ref("expenses", 5), `{"note":"fresh"}`)
	wantError(t, a.call("POST", "/v1/imports/"+imp.Id+"/edits/redo", tokMember, ""), 400, api.ErrorErrorCodeInvalidRequest)
	got := a.importJSON(a.call("GET", "/v1/imports/"+imp.Id, tokMember, ""), 200)
	if got.RowsReady != 6 {
		t.Fatalf("counts after undo/redo = %+v", got)
	}

	// Nothing to undo on a fresh import.
	other := a.uploadOK(tokMember, "o.xlsx", reviewFile(t))
	wantError(t, a.call("POST", "/v1/imports/"+other.Id+"/edits/undo", tokMember, ""), 400, api.ErrorErrorCodeInvalidRequest)
	rec := a.call("GET", "/v1/imports/"+other.Id+"/edits", tokMember, "")
	var hist api.ImportEditHistory
	_ = json.Unmarshal(rec.Body.Bytes(), &hist)
	if rec.Code != 200 || hist.CanUndo || hist.CanRedo || hist.Items == nil || len(hist.Items) != 0 || hist.Trimmed {
		t.Fatalf("empty history = %d %s", rec.Code, rec.Body)
	}
}

func TestImportReviewHistoryIsCapped(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	for i := 0; i < store.MaxEditSteps+5; i++ {
		a.edit(imp.Id, ref("expenses", 4), fmt.Sprintf(`{"note":"n%d"}`, i))
	}
	rec := a.call("GET", "/v1/imports/"+imp.Id+"/edits", tokMember, "")
	var h api.ImportEditHistory
	_ = json.Unmarshal(rec.Body.Bytes(), &h)
	if len(h.Items) != store.MaxEditSteps || !h.Trimmed || h.Items[0].Id != store.MaxEditSteps+5 || h.Items[len(h.Items)-1].Id != 6 {
		t.Fatalf("history = %d items, trimmed %v, newest %d, oldest %d", len(h.Items), h.Trimmed, h.Items[0].Id, h.Items[len(h.Items)-1].Id)
	}
	if a.count("import_edit_rows") != store.MaxEditSteps {
		t.Fatalf("snapshots = %d", a.count("import_edit_rows"))
	}
	// Undo still walks back through what is kept.
	a.action("/edits/undo", imp.Id, "")
	if n := nstr(a.row(imp.Id, "expenses", 4).Note); n != fmt.Sprintf("n%d", store.MaxEditSteps+3) {
		t.Fatalf("note = %q", n)
	}
}

func TestImportReviewSnapshotCapDropsOldestSteps(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	id, _ := parseID(imp.Id)
	// Fill the history with fake snapshots up to the cap (a bulk step over 50,000
	// rows would otherwise be needed), then make one more real step.
	if _, err := a.db.Exec(`INSERT INTO import_edits (import_id, user_id, seq, action, rows_changed)
		SELECT ?, ?, 1, 'edit', 1`, id, a.memberID()); err != nil {
		t.Fatal(err)
	}
	if _, err := a.db.Exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
		INSERT INTO import_edit_rows (edit_id, import_id, sheet, row_number, ready, skipped, edited)
		SELECT (SELECT id FROM import_edits WHERE import_id = ?), ?, 'expenses', i + 1, 1, 0, 0 FROM n`,
		store.MaxEditSnapshots, id, id); err != nil {
		t.Fatal(err)
	}
	h := a.edit(imp.Id, ref("expenses", 4), `{"note":"x"}`).History
	if !h.Trimmed || len(h.Items) != 1 || h.Items[0].Id != 2 || a.count("import_edit_rows") != 1 {
		t.Fatalf("history = %+v snapshots %d", h, a.count("import_edit_rows"))
	}
}

func TestImportReviewDoesNotExtendExpiry(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	var before string
	a.db.QueryRow(`SELECT created_at FROM imports`).Scan(&before)
	a.edit(imp.Id, ref("expenses", 4), `{"note":"x"}`)
	a.action("/rows/skip", imp.Id, `{"target":`+ref("expenses", 4)+`}`)
	a.action("/edits/undo", imp.Id, "")
	var after string
	a.db.QueryRow(`SELECT created_at FROM imports`).Scan(&after)
	if before != after {
		t.Fatalf("created_at moved: %s -> %s", before, after)
	}
	if _, err := a.db.Exec(`UPDATE imports SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 hours')`); err != nil {
		t.Fatal(err)
	}
	wantError(t, a.call("GET", "/v1/imports/"+imp.Id+"/rows", tokMember, ""), 409, api.ErrorErrorCodeImportWrongStatus)
	if a.count("import_edits") != 0 || a.count("import_edit_rows") != 0 {
		t.Fatal("expiry kept the history")
	}
}

func TestImportReviewDiscardDeletesHistory(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokMember, "r.xlsx", reviewFile(t))
	a.edit(imp.Id, ref("expenses", 4), `{"note":"x"}`)
	if a.count("import_edit_rows") != 1 {
		t.Fatal("no snapshot")
	}
	if rec := a.call("DELETE", "/v1/imports/"+imp.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("discard = %d", rec.Code)
	}
	if a.count("import_edits") != 0 || a.count("import_edit_rows") != 0 {
		t.Fatal("discard kept the history")
	}
}

func TestImportReviewOwnershipAndStatus(t *testing.T) {
	a := newTestAPI(t)
	imp := a.uploadOK(tokAdmin, "r.xlsx", reviewFile(t))
	t4 := `{"target":` + ref("expenses", 4) + `}`
	routes := [][3]string{
		{"GET", "/rows", ""},
		{"POST", "/rows/edit", `{"target":` + ref("expenses", 4) + `,"changes":{"note":"x"}}`},
		{"POST", "/rows/skip", t4},
		{"POST", "/rows/restore", t4},
		{"POST", "/rows/revert", t4},
		{"GET", "/edits", ""},
		{"POST", "/edits/undo", ""},
		{"POST", "/edits/redo", ""},
	}
	for _, r := range routes {
		wantError(t, a.call(r[0], "/v1/imports/"+imp.Id+r[1], tokMember, r[2]), 404, api.ErrorErrorCodeNotFound)
		wantError(t, a.call(r[0], "/v1/imports/nope"+r[1], tokMember, r[2]), 404, api.ErrorErrorCodeNotFound)
	}
	if a.count("import_edits") != 0 {
		t.Fatal("another user's call wrote history")
	}
	// Outside review every route is a 409.
	for _, status := range []string{"running", "completed", "cancelled", "failed", "undone"} {
		if _, err := a.db.Exec(`UPDATE imports SET status = ?, failure_reason = CASE WHEN ? = 'failed' THEN 'x' END`, status, status); err != nil {
			t.Fatal(err)
		}
		for _, r := range routes {
			rec := a.call(r[0], "/v1/imports/"+imp.Id+r[1], tokAdmin, r[2])
			if rec.Code != 409 {
				t.Errorf("%s %s in %s = %d, want 409", r[0], r[1], status, rec.Code)
			}
			wantError(t, rec, 409, api.ErrorErrorCodeImportWrongStatus)
		}
	}
	wantError(t, a.call("POST", "/v1/imports/"+imp.Id+"/rows/edit", tokAdmin, `not json`), 400, api.ErrorErrorCodeInvalidRequest)
}

func TestImportReviewNeedsAuth(t *testing.T) {
	a := newTestAPI(t)
	for _, p := range []string{"/rows", "/edits"} {
		rec := httptest.NewRecorder()
		a.h.ServeHTTP(rec, httptest.NewRequest("GET", "/v1/imports/1"+p, nil))
		if rec.Code != 401 {
			t.Errorf("%s = %d", p, rec.Code)
		}
	}
}
