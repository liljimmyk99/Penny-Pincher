package store

import (
	"context"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/liljimmyk99/penny-pincher/backend/migrations"
)

var defaultPreferences = Preferences{
	CurrencySymbol: "$", NumberFormat: "comma_dot", DateFormat: "mdy", WeekStart: "sunday",
	LandingMonth: "current", IncomeView: "net",
	OpenOn: "summary", ShowCents: true, CompareLastMonth: true, ShowUnconfirmed: true,
}

// samePreferences reports whether a and b are equal, comparing the last viewed month by value.
func samePreferences(a, b Preferences) bool {
	if (a.LastViewedMonth == nil) != (b.LastViewedMonth == nil) {
		return false
	}
	if a.LastViewedMonth != nil && *a.LastViewedMonth != *b.LastViewedMonth {
		return false
	}
	a.LastViewedMonth, b.LastViewedMonth = nil, nil
	return a == b
}

func TestNewUserGetsDefaultPreferences(t *testing.T) {
	f := newCatFixture(t)
	p, err := UserPreferences{DB: f.db}.Get(context.Background(), f.a)
	if err != nil {
		t.Fatal(err)
	}
	if !samePreferences(p, defaultPreferences) {
		t.Fatalf("preferences = %+v", p)
	}
}

func TestUpdatePreferencesRoundTripsAndIsScopedToUser(t *testing.T) {
	ctx := context.Background()
	f := newCatFixture(t)
	s := UserPreferences{DB: f.db}
	got, err := s.Update(ctx, f.a, PreferencesPatch{
		CurrencySymbol: ptr("€"), NumberFormat: ptr("dot_comma"), DateFormat: ptr("iso"),
		WeekStart: ptr("monday"), LandingMonth: ptr("last_viewed"), IncomeView: ptr("gross"),
		OpenOn: ptr("trends"), ShowCents: ptr(false), CompareLastMonth: ptr(false), ShowUnconfirmed: ptr(false),
		NavCollapsed: ptr(true), SetLastViewedMonth: true, LastViewedMonth: ptr("2026-03"),
	})
	if err != nil {
		t.Fatal(err)
	}
	want := Preferences{
		CurrencySymbol: "€", NumberFormat: "dot_comma", DateFormat: "iso", WeekStart: "monday",
		LandingMonth: "last_viewed", LastViewedMonth: ptr("2026-03"), IncomeView: "gross", NavCollapsed: true,
		OpenOn: "trends",
	}
	if !samePreferences(got, want) {
		t.Fatalf("after update = %+v", got)
	}
	if again, _ := s.Get(ctx, f.a); !samePreferences(again, want) {
		t.Fatalf("get after update = %+v", again)
	}
	// Only the fields sent change; null clears last_viewed_month.
	got, err = s.Update(ctx, f.a, PreferencesPatch{SetLastViewedMonth: true})
	if err != nil {
		t.Fatal(err)
	}
	want.LastViewedMonth = nil
	if !samePreferences(got, want) {
		t.Fatalf("after clearing = %+v", got)
	}
	// B is untouched.
	if b, _ := s.Get(ctx, f.b); !samePreferences(b, defaultPreferences) {
		t.Fatalf("other user's preferences = %+v", b)
	}
}

func TestUpdatePreferencesRejectsInvalidValues(t *testing.T) {
	ctx := context.Background()
	f := newCatFixture(t)
	s := UserPreferences{DB: f.db}
	for field, p := range map[string]PreferencesPatch{
		"currency_symbol":   {CurrencySymbol: ptr("")},
		"number_format":     {NumberFormat: ptr("dot_dot")},
		"date_format":       {DateFormat: ptr("ymd")},
		"week_start":        {WeekStart: ptr("friday")},
		"landing_month":     {LandingMonth: ptr("next")},
		"income_view":       {IncomeView: ptr("after_tax")},
		"open_on":           {OpenOn: ptr("search")},
		"last_viewed_month": {SetLastViewedMonth: true, LastViewedMonth: ptr("2026-13")},
		"body":              {},
	} {
		_, err := s.Update(ctx, f.a, p)
		wantValidation(t, err, field)
	}
	if _, err := s.Update(ctx, f.a, PreferencesPatch{CurrencySymbol: ptr("CHF.X")}); err == nil {
		t.Fatal("a 5-character currency symbol was accepted")
	}
	if p, _ := s.Get(ctx, f.a); !samePreferences(p, defaultPreferences) {
		t.Fatalf("a rejected update changed preferences: %+v", p)
	}
}

// 0004 gives users that already exist a row with the defaults.
func TestMigrate0004BackfillsExistingUsers(t *testing.T) {
	ctx := context.Background()
	db, err := Open(filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	old := fstest.MapFS{}
	for _, n := range []string{"0001_init.sql", "0002_imports.sql", "0003_username_password_auth.sql"} {
		b, err := migrations.FS.ReadFile(n)
		if err != nil {
			t.Fatal(err)
		}
		old[n] = &fstest.MapFile{Data: b}
	}
	if err := migrate(ctx, db, old); err != nil {
		t.Fatal(err)
	}
	res, err := db.Exec(`INSERT INTO users (username, password_hash) VALUES ('existing', 'h')`)
	if err != nil {
		t.Fatal(err)
	}
	id, _ := res.LastInsertId()
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	p, err := UserPreferences{DB: db}.Get(ctx, id)
	if err != nil || !samePreferences(p, defaultPreferences) {
		t.Fatalf("backfilled preferences = %+v, %v", p, err)
	}
}
