package http

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

type searchFixture struct {
	*testAPI
	food, housing string
	src           string
	exp           []api.Expense
	inc           map[string]any
}

// newSearchHTTP returns a test API where the member has two expenses, a refund and an income entry.
func newSearchHTTP(t *testing.T) *searchFixture {
	a := newTestAPI(t)
	f := &searchFixture{testAPI: a, food: a.category(tokMember, "Food").Id, housing: a.category(tokMember, "Housing").Id,
		src: a.incomeSource(tokMember, "Other").Id}
	for _, e := range []struct {
		date  string
		cents int64
		cat   string
		mer   string
	}{
		{"2024-03-05", 1250, f.food, "Shop"}, {"2024-03-10", 500, f.housing, "Corner Store"},
		{"2025-03-02", -300, f.food, "Shop"},
	} {
		f.exp = append(f.exp, a.createExpense(tokMember, fmt.Sprintf(
			`{"date":%q,"amount_cents":%d,"category_id":%q,"merchant_name":%q}`, e.date, e.cents, e.cat, e.mer)))
	}
	f.inc = a.entryOn(tokMember, f.src, "2024-03-31")
	return f
}

// search returns the member's results for query, which is empty or starts with "?".
func (f *searchFixture) search(query string) api.SearchResult {
	f.t.Helper()
	rec := f.call("GET", "/v1/search"+query, tokMember, "")
	if rec.Code != http.StatusOK {
		f.t.Fatalf("search %s = %d (%s)", query, rec.Code, rec.Body)
	}
	var res api.SearchResult
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		f.t.Fatal(err)
	}
	return res
}

// bulk posts body to the bulk edit route as the member, failing the test unless the status is want.
// The result is decoded only for a 200.
func (f *searchFixture) bulk(body string, want int) api.BulkEditResult {
	f.t.Helper()
	rec := f.call("POST", "/v1/bulk-edits", tokMember, body)
	if rec.Code != want {
		f.t.Fatalf("bulk %s = %d, want %d (%s)", body, rec.Code, want, rec.Body)
	}
	var res api.BulkEditResult
	if want == http.StatusOK {
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			f.t.Fatal(err)
		}
	}
	return res
}

func TestSearchHTTP(t *testing.T) {
	f := newSearchHTTP(t)
	res := f.search("?q=shop")
	if len(res.Items) != 2 || res.Counts.Expenses != 2 || res.Counts.Total != 2 || len(res.Merchants) != 1 ||
		res.Merchants[0].Name != "Shop" || res.Merchants[0].Entries != 2 || res.Merchants[0].TotalCents != 950 {
		t.Fatalf("result = %+v", res)
	}
	if e := res.Items[0]; e.Type != "expense" || e.AmountCents == nil || *e.AmountCents != -300 || e.Merchant == nil {
		t.Fatalf("first item = %+v", e)
	}
	if res.NextCursor.IsNull() != true {
		t.Fatal("expected no next page")
	}
	inc := f.search("?type=income")
	if len(inc.Items) != 1 || inc.Items[0].NetCents == nil || *inc.Items[0].NetCents != 7000 ||
		inc.Items[0].IncomeSourceName == nil || *inc.Items[0].IncomeSourceName != "Other" ||
		inc.Counts.Expenses != 3 || inc.Counts.Income != 1 {
		t.Fatalf("income = %+v", inc)
	}
	if got := f.search("?refunds_only=true&year=2025&month=3"); len(got.Items) != 1 {
		t.Fatalf("refunds = %+v", got)
	}
	if got := f.search("?category_id=" + f.housing + "&min_amount_cents=400&max_amount_cents=600"); len(got.Items) != 1 {
		t.Fatalf("category and amount = %+v", got)
	}
	paged := f.search("?limit=3")
	if len(paged.Items) != 3 || paged.NextCursor.IsNull() {
		t.Fatalf("page 1 = %+v", paged)
	}
	c, _ := paged.NextCursor.Get()
	if rest := f.search("?limit=3&cursor=" + c); len(rest.Items) != 1 || !rest.NextCursor.IsNull() {
		t.Fatalf("page 2 = %+v", rest)
	}
}

func TestSearchHTTPErrors(t *testing.T) {
	f := newSearchHTTP(t)
	for _, q := range []string{"?month=13", "?type=other", "?min_amount_cents=9&max_amount_cents=1", "?cursor=!!"} {
		rec := f.call("GET", "/v1/search"+q, tokMember, "")
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s = %d (%s)", q, rec.Code, rec.Body)
		}
	}
	wantError(t, f.call("GET", "/v1/search", "", ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	// The admin sees their own data only.
	rec := f.call("GET", "/v1/search?q=shop", tokAdmin, "")
	var res api.SearchResult
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil || len(res.Items) != 0 || res.Counts.Total != 0 {
		t.Fatalf("admin sees %s (%v)", rec.Body, err)
	}
}

func TestBulkEditHTTPPreviewApplyUndoRedo(t *testing.T) {
	f := newSearchHTTP(t)
	body := func(dry bool) string {
		return fmt.Sprintf(`{"dry_run":%v,"target":{"filter":{"q":"shop"}},"changes":{"merchant":"Market","category_id":%q,"note":"bulk"}}`,
			dry, f.housing)
	}
	pre := f.bulk(body(true), 200)
	if !pre.DryRun || pre.Matched != 2 || pre.Changed != 2 || pre.Batch != nil || len(pre.CreatedMerchants) != 1 ||
		len(pre.Items) != 2 || *pre.Items[0].Before.Merchant != "Shop" || *pre.Items[0].After.Merchant != "Market" {
		t.Fatalf("preview = %+v", pre)
	}
	if got := f.search("?q=market"); len(got.Items) != 0 {
		t.Fatal("preview wrote")
	}
	res := f.bulk(body(false), 200)
	if res.Batch == nil || res.Changed != 2 || res.History == nil || !res.History.CanUndo {
		t.Fatalf("apply = %+v", res)
	}
	if got := f.search("?q=market"); len(got.Items) != 2 {
		t.Fatalf("after apply = %+v", got)
	}
	// The refund keeps its sign when its amount is edited too.
	f.bulk(fmt.Sprintf(`{"target":{"expense_ids":[%q,%q]},"changes":{"amount_cents":700}}`, f.exp[0].Id, f.exp[2].Id), 200)
	if got := f.search("?refunds_only=true"); len(got.Items) != 1 || *got.Items[0].AmountCents != -700 {
		t.Fatalf("refund = %+v", got.Items)
	}

	list := func() api.BulkEditHistory {
		rec := f.call("GET", "/v1/bulk-edits", tokMember, "")
		var h api.BulkEditHistory
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &h) != nil {
			t.Fatalf("list = %d %s", rec.Code, rec.Body)
		}
		return h
	}
	h := list()
	if len(h.Items) != 2 || !h.CanUndo || h.CanRedo || h.Items[0].Undone || len(h.Items[1].Fields) != 3 {
		t.Fatalf("history = %+v", h)
	}
	// Older batch: conflict; unknown: not found.
	wantError(t, f.call("POST", "/v1/bulk-edits/"+h.Items[1].Id+"/undo", tokMember, ""), http.StatusConflict, api.ErrorErrorCodeNotLatestBatch)
	wantError(t, f.call("POST", "/v1/bulk-edits/999/undo", tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, f.call("POST", "/v1/bulk-edits/x/redo", tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, f.call("POST", "/v1/bulk-edits/"+h.Items[0].Id+"/redo", tokMember, ""), http.StatusConflict, api.ErrorErrorCodeNothingToRedo)
	// Another user cannot touch it.
	wantError(t, f.call("POST", "/v1/bulk-edits/"+h.Items[0].Id+"/undo", tokAdmin, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)

	rec := f.call("POST", "/v1/bulk-edits/"+h.Items[0].Id+"/undo", tokMember, "")
	var u api.BulkEditUndoResult
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &u) != nil || u.Restored != 2 || !u.History.CanRedo {
		t.Fatalf("undo = %d %s", rec.Code, rec.Body)
	}
	if got := f.search("?refunds_only=true"); *got.Items[0].AmountCents != -300 {
		t.Fatalf("after undo = %+v", got.Items)
	}
	rec = f.call("POST", "/v1/bulk-edits/"+h.Items[0].Id+"/redo", tokMember, "")
	if rec.Code != 200 {
		t.Fatalf("redo = %d %s", rec.Code, rec.Body)
	}
	if got := f.search("?refunds_only=true"); *got.Items[0].AmountCents != -700 {
		t.Fatalf("after redo = %+v", got.Items)
	}
}

// The import review's rules apply: a bad date, an over-long note, or income
// figures that don't add up fail the whole edit and write nothing.
func TestBulkEditHTTPChecks(t *testing.T) {
	f := newSearchHTTP(t)
	long := make([]byte, 600)
	for i := range long {
		long[i] = 'x'
	}
	ids := fmt.Sprintf(`"target":{"expense_ids":[%q]}`, f.exp[0].Id)
	for name, body := range map[string]string{
		"long note":        `{` + ids + `,"changes":{"note":"` + string(long) + `"}}`,
		"date before 1900": `{` + ids + `,"changes":{"date":{"mode":"exact","date":"1800-01-01"}}}`,
		"taxable > gross":  fmt.Sprintf(`{"target":{"income_ids":[%q]},"changes":{"gross_taxable_cents":99999}}`, f.inc["id"]),
		"no target":        `{"target":{},"changes":{"note":"x"}}`,
		"no changes":       `{` + ids + `,"changes":{}}`,
		"unknown source":   fmt.Sprintf(`{"target":{"income_ids":[%q]},"changes":{"source_id":"999"}}`, f.inc["id"]),
		"mixed category":   fmt.Sprintf(`{"target":{"expense_ids":[%q],"income_ids":[%q]},"changes":{"category_id":%q}}`, f.exp[0].Id, f.inc["id"], f.housing),
	} {
		t.Run(name, func(t *testing.T) {
			f.bulk(body, 400)
		})
	}
	// The preview reports the problem instead of failing.
	pre := f.bulk(fmt.Sprintf(`{"dry_run":true,"target":{"income_ids":[%q]},"changes":{"gross_taxable_cents":99999}}`, f.inc["id"]), 200)
	if len(pre.Problems) != 1 || pre.Problems[0].Code != "taxable_exceeds_gross" {
		t.Fatalf("problems = %+v", pre.Problems)
	}
	if got := f.search("?q=shop"); got.Items[1].Note != nil {
		t.Fatalf("a refused edit wrote: %+v", got.Items[1])
	}
	h := f.call("GET", "/v1/bulk-edits", tokMember, "")
	var hist api.BulkEditHistory
	if err := json.Unmarshal(h.Body.Bytes(), &hist); err != nil || len(hist.Items) != 0 {
		t.Fatalf("history = %s", h.Body)
	}
}

func TestBulkEditHTTPDayOfMonthAndIncome(t *testing.T) {
	f := newSearchHTTP(t)
	f.bulk(fmt.Sprintf(`{"target":{"expense_ids":[%q],"income_ids":[%q]},"changes":{"date":{"mode":"day_of_month","day":31}}}`,
		f.exp[1].Id, f.inc["id"]), 200)
	if got := f.search("?q=corner"); got.Items[0].Date.String() != "2024-03-31" {
		t.Fatalf("expense date = %v", got.Items[0].Date)
	}
	f.bulk(fmt.Sprintf(`{"target":{"income_ids":[%q]},"changes":{"gross_cents":20000,"net_cents":15000}}`, f.inc["id"]), 200)
	got := f.search("?type=income")
	if *got.Items[0].GrossCents != 20000 || *got.Items[0].NetCents != 15000 || *got.Items[0].GrossTaxableCents != 9000 {
		t.Fatalf("income = %+v", got.Items[0])
	}
}

func TestSimilarMerchantsHTTP(t *testing.T) {
	f := newSearchHTTP(t)
	match := func(query, token string, want int) api.ImportMerchantMatch {
		t.Helper()
		rec := f.call("GET", "/v1/merchants/similar"+query, token, "")
		if rec.Code != want {
			t.Fatalf("similar %s = %d, want %d (%s)", query, rec.Code, want, rec.Body)
		}
		var res api.ImportMerchantMatch
		if want == http.StatusOK {
			if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
				t.Fatal(err)
			}
		}
		return res
	}
	if m := match("?name=Corner+Stroe", tokMember, http.StatusOK); m.Kind != "similar" || len(m.Similar) != 1 || m.Similar[0] != "Corner Store" {
		t.Errorf("typo = %+v", m)
	}
	if m := match("?name=shop", tokMember, http.StatusOK); m.Kind != "exact" {
		t.Errorf("exact = %+v", m)
	}
	// Another user's merchants are never suggested.
	if m := match("?name=Corner+Stroe", tokAdmin, http.StatusOK); m.Kind != "new" || len(m.Similar) != 0 {
		t.Errorf("other user = %+v", m)
	}
	match("?name=++", tokMember, http.StatusBadRequest)
}

func TestSearchReturnsRefundLink(t *testing.T) {
	f := newSearchHTTP(t)
	f.createExpense(tokMember, fmt.Sprintf(
		`{"date":"2025-04-01","amount_cents":-100,"category_id":%q,"merchant_name":"Linked","refunded_expense_id":%q}`, f.food, f.exp[0].Id))
	res := f.search("?q=linked")
	if len(res.Items) != 1 || res.Items[0].RefundedExpenseId == nil || *res.Items[0].RefundedExpenseId != f.exp[0].Id {
		t.Fatalf("result = %+v", res.Items)
	}
}

func TestBulkDeleteHTTP(t *testing.T) {
	f := newSearchHTTP(t)
	body := `{"delete":true,"dry_run":%v,"target":{"filter":{"q":"shop"}}}`
	pre := f.bulk(fmt.Sprintf(body, true), 200)
	if pre.Deletion == nil || pre.Deletion.ExpenseCount+pre.Deletion.RefundCount != pre.Matched || pre.Batch != nil ||
		len(pre.Deletion.Items) != pre.Matched || pre.Matched == 0 {
		t.Fatalf("preview = %+v", pre)
	}
	res := f.bulk(fmt.Sprintf(body, false), 200)
	if res.Batch == nil || res.Batch.Action != "delete" || res.Changed != pre.Matched {
		t.Fatalf("delete = %+v", res)
	}
	if rec := f.call("POST", "/v1/bulk-edits/"+res.Batch.Id+"/undo", tokMember, ""); rec.Code != 200 {
		t.Fatalf("undo = %d (%s)", rec.Code, rec.Body)
	}
	f.bulk(`{"delete":true,"changes":{"note":"x"},"target":{"filter":{}}}`, 400)
	f.bulk(`{"target":{"filter":{}}}`, 400)
}
