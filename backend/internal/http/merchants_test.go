package http

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

// merchantList returns the merchants for query, which is empty or starts with "?", as token's user.
func (a *testAPI) merchantList(token, query string) []api.Merchant {
	a.t.Helper()
	rec := a.call("GET", "/v1/merchants"+query, token, "")
	if rec.Code != http.StatusOK {
		a.t.Fatalf("list merchants: %d %s", rec.Code, rec.Body)
	}
	var out struct{ Items []api.Merchant }
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		a.t.Fatal(err)
	}
	return out.Items
}

func TestListMerchantsForSettings(t *testing.T) {
	a := newTestAPI(t)
	for _, m := range []string{"Corner Cafe", "Corner Cafe", "The Corner Shop", "Bakery"} {
		a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, m))
	}
	got := a.merchantList(tokMember, "?q=CORNER&match=contains&include_counts=true")
	if len(got) != 2 || got[0].Name != "Corner Cafe" || *got[0].EntryCount != 2 || *got[1].EntryCount != 1 {
		t.Fatalf("settings list = %+v", got)
	}
	// Autocomplete: a prefix, and no entry_count in the body.
	rec := a.call("GET", "/v1/merchants?q=corner", tokMember, "")
	if strings.Contains(rec.Body.String(), "entry_count") || strings.Count(rec.Body.String(), `"name"`) != 1 {
		t.Fatalf("autocomplete = %s", rec.Body)
	}
	if got := a.merchantList(tokAdmin, "?include_counts=true"); len(got) != 0 {
		t.Fatalf("admin sees member's merchants: %+v", got)
	}
	wantError(t, a.call("GET", "/v1/merchants?match=suffix", tokMember, ""), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
}

func TestListMerchantsTopCategory(t *testing.T) {
	a := newTestAPI(t)
	food, fun := a.category(tokMember, "Food").Id, a.category(tokMember, "Entertainment").Id
	add := func(merchant, category, date string, cents int64) {
		body := a.expenseBody(tokMember, date, cents, merchant)
		a.createExpense(tokMember, strings.Replace(body, `"`+food+`"`, `"`+category+`"`, 1))
	}
	// Most used wins over most recent; refunds don't count.
	add("Most", fun, "2026-03-01", 100)
	add("Most", fun, "2026-03-02", 100)
	add("Most", food, "2026-03-09", 100)
	add("Most", food, "2026-03-10", -50)
	add("Most", food, "2026-03-11", -50)
	// A tie goes to the latest date, then to the latest added.
	add("Tie Date", fun, "2026-03-05", 100)
	add("Tie Date", food, "2026-03-04", 100)
	add("Tie Id", food, "2026-03-05", 100)
	add("Tie Id", fun, "2026-03-05", 100)
	add("Refunds Only", food, "2026-03-01", -100)

	got := map[string]string{}
	for _, m := range a.merchantList(tokMember, "?include_counts=true") {
		if m.TopCategoryId != nil {
			got[m.Name] = *m.TopCategoryId
		}
	}
	want := map[string]string{"Most": fun, "Tie Date": fun, "Tie Id": fun}
	if !maps.Equal(got, want) {
		t.Fatalf("top categories = %v, want %v", got, want)
	}
	if rec := a.call("GET", "/v1/merchants", tokMember, ""); strings.Contains(rec.Body.String(), "top_category_id") {
		t.Fatalf("without include_counts = %s", rec.Body)
	}
	if got := a.merchantList(tokAdmin, "?include_counts=true"); len(got) != 0 {
		t.Fatalf("admin sees member's merchants: %+v", got)
	}
}

func TestRenameMerchantHTTP(t *testing.T) {
	a := newTestAPI(t)
	cafe := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, "Corner Cafe")).Merchant
	a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, "Bakery"))

	rec := a.call("PATCH", "/v1/merchants/"+cafe.Id, tokMember, `{"name":"Corner Coffee"}`)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"name":"Corner Coffee"`) {
		t.Fatalf("rename: %d %s", rec.Code, rec.Body)
	}
	wantError(t, a.call("PATCH", "/v1/merchants/"+cafe.Id, tokMember, `{"name":"BAKERY"}`), http.StatusConflict, api.ErrorErrorCodeNameTaken)
	wantError(t, a.call("PATCH", "/v1/merchants/"+cafe.Id, tokAdmin, `{"name":"Mine"}`), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("PATCH", "/v1/merchants/abc", tokMember, `{"name":"Mine"}`), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("PATCH", "/v1/merchants/"+cafe.Id, tokMember, `{"name":""}`), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
}

func TestMergeMerchantsHTTP(t *testing.T) {
	a := newTestAPI(t)
	keep := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 1000, "Corner Cafe")).Merchant
	dup := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-02", 250, "corner cafe ltd")).Merchant
	a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-03", -50, "corner cafe ltd"))
	bakery := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-04", 700, "Bakery")).Merchant
	adminOwn := a.createExpense(tokAdmin, a.expenseBody(tokAdmin, "2026-03-04", 700, "Bakery")).Merchant
	rec := a.call("POST", "/v1/saved-trends", tokMember, `{"name":"Coffee","match_type":"merchant","merchant_id":"`+dup.Id+`","measure":"amount"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("saved trend: %d %s", rec.Code, rec.Body)
	}
	trendQuery := "/v1/trends/custom?merchant_id=" + keep.Id + "&from=2026-03-01&to=2026-03-31"
	before := a.call("GET", "/v1/trends/custom?category_id="+a.category(tokMember, "Food").Id+"&from=2026-03-01&to=2026-03-31", tokMember, "").Body.String()

	wantError(t, a.call("POST", "/v1/merchants/merge", tokMember, `{"ids":["`+keep.Id+`"],"name":"x"}`), http.StatusBadRequest, api.ErrorErrorCodeMergeNeedsTwo)
	wantError(t, a.call("POST", "/v1/merchants/merge", tokMember, `{"ids":["`+keep.Id+`","`+keep.Id+`"],"name":"x"}`), http.StatusBadRequest, api.ErrorErrorCodeMergeNeedsTwo)
	wantError(t, a.call("POST", "/v1/merchants/merge", tokMember, `{"ids":["`+keep.Id+`","`+adminOwn.Id+`"],"name":"x"}`), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("POST", "/v1/merchants/merge", tokMember, `{"ids":["`+keep.Id+`","`+dup.Id+`"],"name":"bakery"}`), http.StatusConflict, api.ErrorErrorCodeNameTaken)

	rec = a.call("POST", "/v1/merchants/merge", tokMember, `{"ids":["`+keep.Id+`","`+dup.Id+`"],"name":"CORNER CAFE"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("merge: %d %s", rec.Code, rec.Body)
	}
	var res api.MerchantMergeResult
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if res.Merchant.Id != keep.Id || res.Merchant.Name != "CORNER CAFE" || res.EntriesChanged != 2 || res.SavedTrendsChanged != 1 {
		t.Fatalf("merge result = %s", rec.Body)
	}
	if got := a.merchantList(tokMember, "?include_counts=true"); len(got) != 2 || got[0].Id != bakery.Id || *got[1].EntryCount != 3 {
		t.Fatalf("merchants after merge = %+v", got)
	}
	// Entries and the custom trend show only the kept merchant; totals are unchanged.
	exps, _ := a.listExpenses(tokMember, "")
	for _, e := range exps {
		if e.Merchant.Id == dup.Id {
			t.Fatalf("an entry still uses the merged merchant: %+v", e)
		}
	}
	if after := a.call("GET", "/v1/trends/custom?category_id="+a.category(tokMember, "Food").Id+"&from=2026-03-01&to=2026-03-31", tokMember, "").Body.String(); after != before {
		t.Fatalf("category trend changed:\n%s\n%s", before, after)
	}
	if rec := a.call("GET", trendQuery, tokMember, ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "1200") {
		t.Fatalf("merchant trend = %s", rec.Body)
	}
	if got := a.merchantList(tokAdmin, ""); len(got) != 1 || got[0].Id != adminOwn.Id {
		t.Fatalf("admin's merchants = %+v", got)
	}

	undo := "/v1/merchants/merges/" + res.UndoId + "/undo"
	wantError(t, a.call("POST", undo, tokAdmin, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	if rec := a.call("POST", undo, tokMember, ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"entries_changed":2`) {
		t.Fatalf("undo: %d %s", rec.Code, rec.Body)
	}
	if got := a.merchantList(tokMember, ""); len(got) != 3 {
		t.Fatalf("merchants after undo = %+v", got)
	}
	wantError(t, a.call("POST", undo, tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
}

func TestDeleteMerchantHTTP(t *testing.T) {
	a := newTestAPI(t)
	stray := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, "Cofee Shop"))
	if rec := a.call("DELETE", "/v1/expenses/"+stray.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete expense: %d %s", rec.Code, rec.Body)
	}
	used := a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, "Bakery")).Merchant
	rec := a.call("POST", "/v1/saved-trends", tokMember, `{"name":"Coffee","match_type":"merchant","merchant_id":"`+stray.Merchant.Id+`","measure":"amount"}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("saved trend: %d %s", rec.Code, rec.Body)
	}
	got := a.merchantList(tokMember, "?include_counts=true")
	if len(got) != 2 || got[1].Id != stray.Merchant.Id || *got[1].EntryCount != 0 || *got[1].TemplateItemCount != 0 || *got[1].SavedTrendCount != 1 {
		t.Fatalf("counts = %+v", got)
	}

	wantError(t, a.call("DELETE", "/v1/merchants/"+used.Id, tokMember, ""), http.StatusConflict, api.ErrorErrorCodeMerchantInUse)
	wantError(t, a.call("DELETE", "/v1/merchants/"+stray.Merchant.Id, tokAdmin, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("DELETE", "/v1/merchants/abc", tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	if rec := a.call("DELETE", "/v1/merchants/"+stray.Merchant.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", rec.Code, rec.Body)
	}
	if got := a.merchantList(tokMember, ""); len(got) != 1 || got[0].Id != used.Id {
		t.Fatalf("merchants after delete = %+v", got)
	}
	if rec := a.call("GET", "/v1/saved-trends", tokMember, ""); strings.Contains(rec.Body.String(), "Coffee") {
		t.Fatalf("saved trend survived: %s", rec.Body)
	}
}

func TestMerchantSuggestionsHTTP(t *testing.T) {
	a := newTestAPI(t)
	// "Chick-fil-A" and "chickfila" normalize identically; "Bakery" is alone.
	for _, m := range []string{"Chick-fil-A", "chickfila", "chickfila", "Corner Cafe", "Corner Cafee", "Bakery"} {
		a.createExpense(tokMember, a.expenseBody(tokMember, "2026-03-01", 100, m))
	}
	list := func(token string) (names []string, items []api.MerchantSuggestion) {
		t.Helper()
		rec := a.call("GET", "/v1/merchants/suggestions", token, "")
		var out struct{ Items []api.MerchantSuggestion }
		if err := json.Unmarshal(rec.Body.Bytes(), &out); rec.Code != http.StatusOK || err != nil || out.Items == nil {
			t.Fatalf("suggestions: %d %s", rec.Code, rec.Body)
		}
		for _, p := range out.Items {
			names = append(names, p.Merchants[0].Name+"/"+p.Merchants[1].Name)
		}
		return names, out.Items
	}
	names, items := list(tokMember)
	want := []string{"chickfila/Chick-fil-A", "Corner Cafe/Corner Cafee"}
	if !slices.Equal(names, want) || *items[0].Merchants[0].EntryCount != 2 {
		t.Fatalf("suggestions = %v", names)
	}
	if got, _ := list(tokAdmin); len(got) != 0 {
		t.Fatalf("admin sees member's suggestions: %v", got)
	}

	first, second := items[0].Merchants[0].Id, items[0].Merchants[1].Id
	dismiss := func(token, x, y string) *httptest.ResponseRecorder {
		return a.call("POST", "/v1/merchants/suggestions/dismiss", token, `{"merchant_ids":["`+x+`","`+y+`"]}`)
	}
	wantError(t, dismiss(tokAdmin, first, second), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, dismiss(tokMember, first, first), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
	// Either order, twice.
	for _, p := range [][2]string{{second, first}, {first, second}} {
		if rec := dismiss(tokMember, p[0], p[1]); rec.Code != http.StatusNoContent {
			t.Fatalf("dismiss: %d %s", rec.Code, rec.Body)
		}
	}
	if got, _ := list(tokMember); !slices.Equal(got, want[1:]) {
		t.Fatalf("after dismiss = %v", got)
	}

	// Merging a dismissed merchant away takes the dismissal with it.
	other := items[1].Merchants[0].Id
	if rec := a.call("POST", "/v1/merchants/merge", tokMember,
		`{"ids":["`+other+`","`+second+`"],"name":"Corner Cafe"}`); rec.Code != http.StatusOK {
		t.Fatalf("merge: %d %s", rec.Code, rec.Body)
	}
	var n int
	if err := a.db.QueryRow(`SELECT count(*) FROM merchant_suggestion_dismissals`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("dismissals left = %d, %v", n, err)
	}
}
