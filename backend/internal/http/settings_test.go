package http

import (
	"net/http"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

// The Settings routes (#249) are in the spec before their backend issues
// (#250–#253) build them. Until then they answer 501 not_implemented.
func TestSettingsRoutesNotImplementedYet(t *testing.T) {
	a := newTestAPI(t)
	tmpl := a.createTemplate(tokMember, "Settings month")
	for _, c := range []struct{ method, path, body string }{
		{"PATCH", "/v1/me", `{"display_name":"Someone"}`},
		{"GET", "/v1/me/preferences", ""},
		{"PATCH", "/v1/me/preferences", `{"week_start":"monday"}`},
		{"DELETE", "/v1/me/data", `{"confirm":"DELETE"}`},
		{"GET", "/v1/sessions", ""},
		{"DELETE", "/v1/sessions?others=true", ""},
		{"DELETE", "/v1/sessions/1", ""},
		{"PATCH", "/v1/merchants/1", `{"name":"Corner shop"}`},
		{"POST", "/v1/merchants/merge", `{"ids":["1","2"],"name":"Corner shop"}`},
		{"PATCH", "/v1/templates/" + tmpl.Id, `{"is_default":true}`},
		{"POST", "/v1/templates/" + tmpl.Id + "/restore", ""},
	} {
		t.Run(c.method+" "+c.path, func(t *testing.T) {
			wantError(t, a.call(c.method, c.path, tokMember, c.body), http.StatusNotImplemented, api.ErrorErrorCodeNotImplemented)
		})
	}
}
