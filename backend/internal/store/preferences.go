package store

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Preferences is a user's format and display preferences (root AGENTS.md
// §6.15). There is no theme: the app is always dark.
type Preferences struct {
	CurrencySymbol  string
	NumberFormat    string
	DateFormat      string
	WeekStart       string
	LandingMonth    string
	LastViewedMonth *string // YYYY-MM, nil until a month is opened
	IncomeView      string
	NavCollapsed    bool

	OpenOn           string
	ShowCents        bool
	CompareLastMonth bool
	ShowUnconfirmed  bool
}

// PreferencesPatch holds the fields being changed; nil leaves one as it is.
// LastViewedMonth is set when SetLastViewedMonth is true, and then a nil
// value clears it.
type PreferencesPatch struct {
	CurrencySymbol     *string
	NumberFormat       *string
	DateFormat         *string
	WeekStart          *string
	LandingMonth       *string
	SetLastViewedMonth bool
	LastViewedMonth    *string
	IncomeView         *string
	NavCollapsed       *bool
	OpenOn             *string
	ShowCents          *bool
	CompareLastMonth   *bool
	ShowUnconfirmed    *bool
}

// The allowed values of each enum preference, as in api/openapi.yaml.
var preferenceEnums = map[string][]string{
	"number_format": {"comma_dot", "dot_comma", "space_comma"},
	"date_format":   {"mdy", "dmy", "iso"},
	"week_start":    {"sunday", "monday"},
	"landing_month": {"current", "last_viewed"},
	"income_view":   {"gross", "taxable", "net"},
	"open_on":       {"summary", "transactions", "trends", "yearly"},
}

var yearMonthRe = regexp.MustCompile(`^[0-9]{4}-(0[1-9]|1[0-2])$`)

// UserPreferences reads and writes user_preferences. Every user has a row: a
// trigger creates it with the defaults when the user is added (0004).
type UserPreferences struct{ DB *sql.DB }

// Get returns the user's preferences. ErrNotFound means there is no user userID.
func (p UserPreferences) Get(ctx context.Context, userID int64) (Preferences, error) {
	return getPreferences(ctx, p.DB, userID)
}

// Update changes the given fields and returns every preference. patch holds the changes for userID.
// A value that isn't allowed, or a patch that changes nothing, is a validation error and nothing is
// written. ErrNotFound means there is no such user.
func (p UserPreferences) Update(ctx context.Context, userID int64, patch PreferencesPatch) (Preferences, error) {
	sets := []string{}
	args := []any{}
	if patch.CurrencySymbol != nil {
		s := *patch.CurrencySymbol
		if n := utf8.RuneCountInString(s); n < 1 || n > 4 || strings.TrimSpace(s) == "" {
			return Preferences{}, invalid("currency_symbol", "must be 1 to 4 characters")
		}
		sets, args = append(sets, "currency_symbol = ?"), append(args, s)
	}
	for _, f := range []struct {
		col string
		v   *string
	}{
		{"number_format", patch.NumberFormat},
		{"date_format", patch.DateFormat},
		{"week_start", patch.WeekStart},
		{"landing_month", patch.LandingMonth},
		{"income_view", patch.IncomeView},
		{"open_on", patch.OpenOn},
	} {
		if f.v == nil {
			continue
		}
		if !oneOf(*f.v, preferenceEnums[f.col]) {
			return Preferences{}, invalid(f.col, "must be one of "+strings.Join(preferenceEnums[f.col], ", "))
		}
		sets, args = append(sets, f.col+" = ?"), append(args, *f.v)
	}
	if patch.SetLastViewedMonth {
		if m := patch.LastViewedMonth; m != nil && !yearMonthRe.MatchString(*m) {
			return Preferences{}, invalid("last_viewed_month", "must be a month as YYYY-MM")
		}
		sets, args = append(sets, "last_viewed_month = ?"), append(args, patch.LastViewedMonth)
	}
	for _, f := range []struct {
		col string
		v   *bool
	}{
		{"nav_collapsed", patch.NavCollapsed},
		{"show_cents", patch.ShowCents},
		{"compare_last_month", patch.CompareLastMonth},
		{"show_unconfirmed", patch.ShowUnconfirmed},
	} {
		if f.v != nil {
			sets, args = append(sets, f.col+" = ?"), append(args, *f.v)
		}
	}
	if len(sets) == 0 {
		return Preferences{}, invalid("body", "must change at least one preference")
	}

	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return Preferences{}, err
	}
	defer tx.Rollback()
	sets = append(sets, "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
	res, err := tx.ExecContext(ctx,
		`UPDATE user_preferences SET `+strings.Join(sets, ", ")+` WHERE user_id = ?`, append(args, userID)...)
	if err != nil {
		return Preferences{}, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return Preferences{}, err
	} else if n == 0 {
		return Preferences{}, ErrNotFound
	}
	out, err := getPreferences(ctx, tx, userID)
	if err != nil {
		return Preferences{}, err
	}
	return out, tx.Commit()
}

// getPreferences reads userID's preferences through q, the database or a transaction. It returns
// ErrNotFound when there is no row.
func getPreferences(ctx context.Context, q querier, userID int64) (Preferences, error) {
	var (
		p    Preferences
		last sql.NullString
	)
	err := q.QueryRowContext(ctx,
		`SELECT currency_symbol, number_format, date_format, week_start, landing_month,
		        last_viewed_month, income_view, nav_collapsed,
		        open_on, show_cents, compare_last_month, show_unconfirmed
		   FROM user_preferences WHERE user_id = ?`, userID).
		Scan(&p.CurrencySymbol, &p.NumberFormat, &p.DateFormat, &p.WeekStart, &p.LandingMonth,
			&last, &p.IncomeView, &p.NavCollapsed,
			&p.OpenOn, &p.ShowCents, &p.CompareLastMonth, &p.ShowUnconfirmed)
	if errors.Is(err, sql.ErrNoRows) {
		return Preferences{}, ErrNotFound
	}
	if err != nil {
		return Preferences{}, err
	}
	if last.Valid {
		p.LastViewedMonth = &last.String
	}
	return p, nil
}

// oneOf reports whether s is exactly one of allowed.
func oneOf(s string, allowed []string) bool {
	for _, a := range allowed {
		if s == a {
			return true
		}
	}
	return false
}
