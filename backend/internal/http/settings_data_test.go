package http

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
)

func TestTemplateSetDefaultHTTP(t *testing.T) {
	a := newTestAPI(t)
	lean := a.createTemplate(tokMember, "Lean")
	if lean.IsDefault {
		t.Fatal("new template is default")
	}
	got := decode[api.Template](t, a.call("PATCH", "/v1/templates/"+lean.Id, tokMember, `{"is_default":true,"name":"Lean month"}`), http.StatusOK)
	if !got.IsDefault || got.Name != "Lean month" {
		t.Fatalf("patched = %+v", got)
	}
	list := decode[struct{ Items []api.TemplateSummary }](t, a.call("GET", "/v1/templates", tokMember, ""), http.StatusOK)
	n := 0
	for _, it := range list.Items {
		if it.IsDefault {
			n++
			if it.Id != lean.Id {
				t.Fatalf("wrong default: %+v", it)
			}
		}
	}
	if n != 1 {
		t.Fatalf("defaults = %d", n)
	}
	wantError(t, a.call("PATCH", "/v1/templates/"+lean.Id, tokMember, `{"is_default":false}`), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
	wantError(t, a.call("PATCH", "/v1/templates/"+lean.Id, tokMember, `{}`), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
	wantError(t, a.call("PATCH", "/v1/templates/"+lean.Id, tokAdmin, `{"is_default":true}`), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	// Name-only rename still works.
	if got := decode[api.Template](t, a.call("PATCH", "/v1/templates/"+lean.Id, tokMember, `{"name":"Lean"}`), http.StatusOK); got.Name != "Lean" || !got.IsDefault {
		t.Fatalf("rename = %+v", got)
	}
}

func TestTemplateDeleteAndRestoreHTTP(t *testing.T) {
	now := time.Now()
	a := newTestAPIWith(t, func(_ *sql.DB, d *Deps) { d.Now = func() time.Time { return now } })
	tm := a.createTemplate(tokMember, "Month")
	rec := a.call("POST", "/v1/templates/"+tm.Id+"/expense-items", tokMember,
		`{"category_id":"`+a.category(tokMember, "Food").Id+`","merchant_name":"Shop","day_of_month":3,"amount_cents":500}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("item: %d %s", rec.Code, rec.Body)
	}
	if rec := a.call("DELETE", "/v1/templates/"+tm.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
	wantError(t, a.call("GET", "/v1/templates/"+tm.Id, tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	if strings.Contains(a.call("GET", "/v1/templates", tokMember, "").Body.String(), `"Month"`) {
		t.Fatal("deleted template is listed")
	}
	wantError(t, a.call("POST", "/v1/templates/"+tm.Id+"/restore", tokAdmin, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)

	got := decode[api.Template](t, a.call("POST", "/v1/templates/"+tm.Id+"/restore", tokMember, ""), http.StatusOK)
	if got.Name != "Month" || len(got.ExpenseItems) != 1 {
		t.Fatalf("restored = %+v", got)
	}
	wantError(t, a.call("POST", "/v1/templates/"+tm.Id+"/restore", tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)

	// After the window.
	if rec := a.call("DELETE", "/v1/templates/"+tm.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
	now = now.Add(11 * time.Minute)
	wantError(t, a.call("POST", "/v1/templates/"+tm.Id+"/restore", tokMember, ""), http.StatusConflict, api.ErrorErrorCodeRestoreExpired)
}

func TestTemplateRestoreNameTakenHTTP(t *testing.T) {
	a := newTestAPI(t)
	tm := a.createTemplate(tokMember, "Month")
	a.call("DELETE", "/v1/templates/"+tm.Id, tokMember, "")
	a.createTemplate(tokMember, "month")
	wantError(t, a.call("POST", "/v1/templates/"+tm.Id+"/restore", tokMember, ""), http.StatusConflict, api.ErrorErrorCodeNameTaken)
}

func TestDeleteAllDataHTTP(t *testing.T) {
	a := newTestAPI(t)
	logs := captureLogs(t)
	for _, tok := range []string{tokMember, tokAdmin} {
		a.createExpense(tok, a.expenseBody(tok, "2026-03-01", 1234, "Shop"))
	}
	wantError(t, a.call("DELETE", "/v1/me/data", tokMember, `{"confirm":"delete"}`), http.StatusBadRequest, api.ErrorErrorCodeConfirmationRequired)
	wantError(t, a.call("DELETE", "/v1/me/data", tokMember, `{}`), http.StatusBadRequest, api.ErrorErrorCodeConfirmationRequired)
	if n := a.count("expenses"); n != 2 {
		t.Fatalf("expenses after refused delete = %d", n)
	}

	rec := a.call("DELETE", "/v1/me/data", tokMember, `{"confirm":"DELETE"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("delete all: %d %s", rec.Code, rec.Body)
	}
	got := decode[api.DeleteAllDataResult](t, rec, http.StatusOK)
	if got.Expenses != 1 || got.Merchants != 1 || got.Templates != 1 || got.IncomeEntries != 0 {
		t.Fatalf("result = %+v", got)
	}
	if exps, _ := a.listExpenses(tokMember, ""); len(exps) != 0 {
		t.Fatalf("member expenses left: %+v", exps)
	}
	if exps, _ := a.listExpenses(tokAdmin, ""); len(exps) != 1 {
		t.Fatalf("admin expenses = %+v", exps)
	}
	// Still signed in, with categories intact.
	if a.category(tokMember, "Food").Id == "" {
		t.Fatal("categories gone")
	}
	ev := events(t, logs, logging.EventAccountAction)
	if len(ev) != 1 || ev[0]["action"] != logging.ActionDeleteAllData {
		t.Fatalf("account_action lines = %v", ev)
	}
	if strings.Contains(logs.String(), "1234") || strings.Contains(logs.String(), "Shop") {
		t.Fatal("financial data in the logs")
	}
}

func TestDeleteAllDataWhileImportRunsHTTP(t *testing.T) {
	a := newTestAPI(t)
	if _, err := a.db.Exec(`INSERT INTO imports (user_id, file_name, status) VALUES (?, 'x.xlsx', 'running')`, a.memberID()); err != nil {
		t.Fatal(err)
	}
	wantError(t, a.call("DELETE", "/v1/me/data", tokMember, `{"confirm":"DELETE"}`), http.StatusConflict, api.ErrorErrorCodeImportInProgress)
}
