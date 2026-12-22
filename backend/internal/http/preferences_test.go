package http

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

// decodePreferences decodes body as Preferences, failing the test on an error.
func decodePreferences(t *testing.T, body []byte) api.Preferences {
	t.Helper()
	var p api.Preferences
	if err := json.Unmarshal(body, &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestPreferencesDefaultsAndUpdate(t *testing.T) {
	a := newTestAPI(t)
	rec := a.call("GET", "/v1/me/preferences", tokMember, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d (%s)", rec.Code, rec.Body)
	}
	p := decodePreferences(t, rec.Body.Bytes())
	if p.CurrencySymbol != "$" || p.NumberFormat != "comma_dot" || p.DateFormat != "mdy" || p.WeekStart != "sunday" ||
		p.LandingMonth != "current" || !p.LastViewedMonth.IsNull() || p.IncomeView != "net" || p.NavCollapsed ||
		p.OpenOn != "summary" || !p.ShowCents || !p.CompareLastMonth || !p.ShowUnconfirmed {
		t.Fatalf("defaults = %s", rec.Body)
	}

	rec = a.call("PATCH", "/v1/me/preferences", tokMember, `{"week_start":"monday","last_viewed_month":"2026-11","nav_collapsed":true}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d (%s)", rec.Code, rec.Body)
	}
	p = decodePreferences(t, rec.Body.Bytes())
	if p.WeekStart != "monday" || p.LastViewedMonth.MustGet() != "2026-11" || !p.NavCollapsed || p.DateFormat != "mdy" {
		t.Fatalf("after update = %s", rec.Body)
	}
	rec = a.call("PATCH", "/v1/me/preferences", tokMember,
		`{"open_on":"yearly","show_cents":false,"compare_last_month":false,"show_unconfirmed":false}`)
	p = decodePreferences(t, rec.Body.Bytes())
	if rec.Code != http.StatusOK || p.OpenOn != "yearly" || p.ShowCents || p.CompareLastMonth || p.ShowUnconfirmed {
		t.Fatalf("new fields: %d %s", rec.Code, rec.Body)
	}
	// It round-trips, and the admin's preferences are their own.
	if got := decodePreferences(t, a.call("GET", "/v1/me/preferences", tokMember, "").Body.Bytes()); got.WeekStart != "monday" {
		t.Fatalf("get after update: %+v", got)
	}
	if got := decodePreferences(t, a.call("GET", "/v1/me/preferences", tokAdmin, "").Body.Bytes()); got.WeekStart != "sunday" || got.NavCollapsed {
		t.Fatalf("admin's preferences changed: %+v", got)
	}
	// null clears last_viewed_month; the response always carries it as null.
	rec = a.call("PATCH", "/v1/me/preferences", tokMember, `{"last_viewed_month":null}`)
	if rec.Code != http.StatusOK || !decodePreferences(t, rec.Body.Bytes()).LastViewedMonth.IsNull() {
		t.Fatalf("clear: %d %s", rec.Code, rec.Body)
	}
}

func TestPreferencesRejectInvalidValues(t *testing.T) {
	a := newTestAPI(t)
	for _, body := range []string{
		`{}`,
		`{"currency_symbol":""}`,
		`{"currency_symbol":"TOOLONG"}`,
		`{"number_format":"commas"}`,
		`{"date_format":"ydm"}`,
		`{"week_start":"wednesday"}`,
		`{"landing_month":"first"}`,
		`{"income_view":"after_tax"}`,
		`{"last_viewed_month":"2026-1"}`,
		`{"nav_collapsed":"yes"}`,
		`{"open_on":"search"}`,
		`{"show_cents":"no"}`,
		`{"theme":"light"}`,
	} {
		t.Run(body, func(t *testing.T) {
			wantError(t, a.call("PATCH", "/v1/me/preferences", tokMember, body), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
		})
	}
}

func TestUpdateMe(t *testing.T) {
	a := newTestAPI(t)
	rec := a.call("PATCH", "/v1/me", tokMember, `{"display_name":"  New Name  ","email":"new@example.com"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d (%s)", rec.Code, rec.Body)
	}
	var me api.Me
	_ = json.Unmarshal(rec.Body.Bytes(), &me)
	if me.DisplayName.MustGet() != "New Name" || me.Email.MustGet() != "new@example.com" || me.Username != "member" || me.Role != "member" {
		t.Fatalf("me = %s", rec.Body)
	}
	// GET /v1/me sees it, and null clears a field.
	rec = a.call("PATCH", "/v1/me", tokMember, `{"email":null}`)
	_ = json.Unmarshal(rec.Body.Bytes(), &me)
	if rec.Code != http.StatusOK || !me.Email.IsNull() || me.DisplayName.MustGet() != "New Name" {
		t.Fatalf("clear email: %d %s", rec.Code, rec.Body)
	}
	rec = a.call("GET", "/v1/me", tokMember, "")
	_ = json.Unmarshal(rec.Body.Bytes(), &me)
	if !me.Email.IsNull() || me.DisplayName.MustGet() != "New Name" {
		t.Fatalf("get after update: %s", rec.Body)
	}
	// The admin is untouched.
	rec = a.call("GET", "/v1/me", tokAdmin, "")
	_ = json.Unmarshal(rec.Body.Bytes(), &me)
	if me.DisplayName.MustGet() != "Test admin" {
		t.Fatalf("admin changed: %s", rec.Body)
	}
	for _, body := range []string{`{}`, `{"display_name":"   "}`, `{"email":"not an email"}`, `{"role":"admin"}`} {
		wantError(t, a.call("PATCH", "/v1/me", tokMember, body), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
	}
}
