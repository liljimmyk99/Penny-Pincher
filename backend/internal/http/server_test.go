package http

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// testPassword is the password of both seeded users.
const testPassword = "correct horse battery"

const (
	tokAdmin  = "tok-admin"
	tokMember = "tok-member"
	tokStray  = "tok-not-in-sessions" // never issued
)

// testAPI is a router over a fresh database with an admin and a member,
// each seeded with the default categories like a real new account.
type testAPI struct {
	t  *testing.T
	db *sql.DB
	h  http.Handler
}

// newTestAPI returns a test API with the default dependencies.
func newTestAPI(t *testing.T) *testAPI { return newTestAPIWith(t, nil) }

// newTestAPIWith lets a test adjust the router's dependencies; the database
// is passed in because some dependencies (backups) need it. A nil tweak changes nothing.
func newTestAPIWith(t *testing.T, tweak func(*sql.DB, *Deps)) *testAPI {
	t.Helper()
	db := store.NewTestDB(t)
	hasher := auth.NewHasher(auth.TestParams, 2)
	hash, err := hasher.Hash(testPassword)
	if err != nil {
		t.Fatal(err)
	}
	for _, u := range []struct{ name, token string }{{"admin", tokAdmin}, {"member", tokMember}} {
		id, err := store.AddUser(context.Background(), db, store.NewUser{
			Username: u.name, PasswordHash: hash, Email: u.name + "@example.com", DisplayName: "Test " + u.name, Role: u.name,
		})
		if err != nil {
			t.Fatal(err)
		}
		// A session with a known token, so tests can send it as the bearer.
		sum := sha256.Sum256([]byte(u.token))
		if _, err := db.Exec(`INSERT INTO sessions (user_id, token_hash) VALUES (?, ?)`, id, sum[:]); err != nil {
			t.Fatal(err)
		}
	}
	deps := Deps{Version: "test", Data: db, Now: time.Now, Hasher: hasher, Authn: auth.Middleware(store.Sessions{DB: db})}
	if tweak != nil {
		tweak(db, &deps)
	}
	h := NewRouter(deps)
	return &testAPI{t: t, db: db, h: h}
}

// call sends body (a JSON string; "" sends none) and returns the response. method and path make up
// the request, and an empty token sends no Authorization header.
func (a *testAPI) call(method, path, token, body string) *httptest.ResponseRecorder {
	a.t.Helper()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	a.h.ServeHTTP(rec, req)
	return rec
}

// do calls method and path with token on a new test API, with an empty JSON object as the body.
func do(t *testing.T, method, path, token string) *httptest.ResponseRecorder {
	t.Helper()
	return newTestAPI(t).call(method, path, token, "{}")
}

// wantError fails the test unless rec is a JSON error with this status and code and a message.
func wantError(t *testing.T, rec *httptest.ResponseRecorder, status int, code api.ErrorErrorCode) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d (%s)", rec.Code, status, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("content-type = %q", ct)
	}
	var e api.Error
	if err := json.Unmarshal(rec.Body.Bytes(), &e); err != nil {
		t.Fatal(err)
	}
	if e.Error.Code != code || e.Error.Message == "" {
		t.Fatalf("body = %s", rec.Body)
	}
}

func TestMissingOrInvalidTokenIs401(t *testing.T) {
	wantError(t, do(t, "GET", "/v1/me", ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	wantError(t, do(t, "GET", "/v1/me", "garbage"), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	wantError(t, do(t, "GET", "/v1/admin/status", ""), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
}

func TestUnknownTokenIs401(t *testing.T) {
	wantError(t, do(t, "GET", "/v1/me", tokStray), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
	wantError(t, do(t, "GET", "/v1/categories", tokStray), http.StatusUnauthorized, api.ErrorErrorCodeUnauthenticated)
}

func TestMemberOnAdminRouteIs403(t *testing.T) {
	wantError(t, do(t, "GET", "/v1/admin/status", tokMember), http.StatusForbidden, api.ErrorErrorCodeAdminRequired)
	wantError(t, do(t, "GET", "/v1/admin/backups", tokMember), http.StatusForbidden, api.ErrorErrorCodeAdminRequired)
}

func TestGetMeReturnsCurrentUser(t *testing.T) {
	for tok, role := range map[string]string{tokAdmin: "admin", tokMember: "member"} {
		rec := do(t, "GET", "/v1/me", tok)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d (%s)", rec.Code, rec.Body)
		}
		var me api.Me
		if err := json.Unmarshal(rec.Body.Bytes(), &me); err != nil {
			t.Fatal(err)
		}
		if string(me.Role) != role || me.Id == "" || me.Email.IsNull() || me.Email.MustGet() != role+"@example.com" {
			t.Fatalf("me = %+v", me)
		}
	}
}

func TestHealthzNeedsNoToken(t *testing.T) {
	if rec := do(t, "GET", "/healthz", ""); rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
}
