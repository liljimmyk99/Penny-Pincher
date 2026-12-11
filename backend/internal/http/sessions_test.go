package http

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
)

func listSessions(t *testing.T, a *testAPI, tok string) []api.Session {
	t.Helper()
	rec := a.call("GET", "/v1/sessions", tok, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("list sessions: %d %s", rec.Code, rec.Body)
	}
	var out struct{ Items []api.Session }
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.Items
}

func TestListSessionsMarksCurrentAndIsScoped(t *testing.T) {
	a := newTestAPI(t)
	second := login(t, a, "member", testPassword).Token
	login(t, a, "admin", testPassword)

	got := listSessions(t, a, tokMember)
	if len(got) != 2 {
		t.Fatalf("member sessions = %+v", got)
	}
	// Newest first: the one just signed in, then the seeded one, which is current.
	if got[0].Current || !got[1].Current {
		t.Fatalf("current flags = %v, %v", got[0].Current, got[1].Current)
	}
	for _, s := range got {
		if !s.EndsAt.Equal(s.CreatedAt.Add(auth.MaxSessionAge)) || s.LastUsedAt.Before(s.CreatedAt) {
			t.Fatalf("session times = %+v", s)
		}
	}
	// From the other device, that one is current.
	if got := listSessions(t, a, second); !got[0].Current || got[1].Current {
		t.Fatalf("from second device: %+v", got)
	}
	// Only what the table stores is returned.
	rec := a.call("GET", "/v1/sessions", tokMember, "")
	for _, k := range []string{"ip", "device", "location", "token"} {
		if strings.Contains(rec.Body.String(), `"`+k) {
			t.Fatalf("response has %q: %s", k, rec.Body)
		}
	}
}

func TestExpiredSessionsAreNotListed(t *testing.T) {
	a := newTestAPI(t)
	login(t, a, "member", testPassword)
	old := time.Now().Add(-auth.MaxSessionAge - time.Hour).UTC().Format("2006-01-02T15:04:05.000Z")
	if _, err := a.db.Exec(`UPDATE sessions SET created_at = ? WHERE id = (SELECT max(id) FROM sessions)`, old); err != nil {
		t.Fatal(err)
	}
	if got := listSessions(t, a, tokMember); len(got) != 1 || !got[0].Current {
		t.Fatalf("sessions = %+v", got)
	}
}

func TestRevokeSession(t *testing.T) {
	a := newTestAPI(t)
	logs := captureLogs(t)
	second := login(t, a, "member", testPassword).Token
	var other api.Session
	for _, s := range listSessions(t, a, tokMember) {
		if !s.Current {
			other = s
		}
	}
	// The admin can't see or revoke it.
	wantError(t, a.call("DELETE", "/v1/sessions/"+other.Id, tokAdmin, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("DELETE", "/v1/sessions/nope", tokMember, ""), http.StatusNotFound, api.ErrorErrorCodeNotFound)
	if rec := a.call("GET", "/v1/me", second, ""); rec.Code != http.StatusOK {
		t.Fatalf("second device after the admin's attempt: %d", rec.Code)
	}

	if rec := a.call("DELETE", "/v1/sessions/"+other.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("revoke: %d %s", rec.Code, rec.Body)
	}
	wantError(t, a.call("GET", "/v1/me", second, ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	if rec := a.call("GET", "/v1/me", tokMember, ""); rec.Code != http.StatusOK {
		t.Fatalf("current session after revoking the other: %d", rec.Code)
	}

	ev := events(t, logs, logging.EventAccountAction)
	if len(ev) != 1 || ev[0]["action"] != logging.ActionSessionRevoked || fmt.Sprint(ev[0]["session_id"]) != other.Id {
		t.Fatalf("account_action lines = %v", ev)
	}
	if strings.Contains(logs.String(), second) || strings.Contains(logs.String(), tokMember) {
		t.Fatal("a token was logged")
	}

	// Revoking the calling session signs this device out.
	var cur api.Session
	for _, s := range listSessions(t, a, tokMember) {
		if s.Current {
			cur = s
		}
	}
	if rec := a.call("DELETE", "/v1/sessions/"+cur.Id, tokMember, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("revoke current: %d", rec.Code)
	}
	wantError(t, a.call("GET", "/v1/me", tokMember, ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
}

func TestRevokeOtherSessionsKeepsCurrent(t *testing.T) {
	a := newTestAPI(t)
	logs := captureLogs(t)
	second := login(t, a, "member", testPassword).Token
	third := login(t, a, "member", testPassword).Token

	wantError(t, a.call("DELETE", "/v1/sessions", tokMember, ""), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)
	wantError(t, a.call("DELETE", "/v1/sessions?others=false", tokMember, ""), http.StatusBadRequest, api.ErrorErrorCodeInvalidRequest)

	rec := a.call("DELETE", "/v1/sessions?others=true", tokMember, "")
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"revoked":2}` {
		t.Fatalf("revoke others: %d %s", rec.Code, rec.Body)
	}
	for _, tok := range []string{second, third} {
		wantError(t, a.call("GET", "/v1/me", tok, ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	}
	if got := listSessions(t, a, tokMember); len(got) != 1 || !got[0].Current {
		t.Fatalf("left = %+v", got)
	}
	// The admin's session is untouched.
	if rec := a.call("GET", "/v1/me", tokAdmin, ""); rec.Code != http.StatusOK {
		t.Fatalf("admin: %d", rec.Code)
	}
	ev := events(t, logs, logging.EventAccountAction)
	if len(ev) != 1 || ev[0]["action"] != logging.ActionOtherSessionsRevoked || ev[0]["count"] != float64(2) {
		t.Fatalf("account_action lines = %v", ev)
	}
}
