package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

// Merchant is a merchants row. Names are unique per user, case-insensitively.
type Merchant struct {
	ID   int64
	Name string
	// EntryCount is how many expenses and refunds use the merchant, all
	// time. Filled only when ListOptions.IncludeCounts is set.
	EntryCount int
	// TemplateItemCount and SavedTrendCount count the template expense items
	// and saved trends that use it. Filled only with IncludeCounts.
	TemplateItemCount int
	SavedTrendCount   int
	// TopCategoryID is the category the merchant's expenses use most, refunds
	// excluded; 0 when it has none. Filled only with IncludeCounts.
	TopCategoryID int64
}

// ListOptions narrow and enrich Merchants.List.
type ListOptions struct {
	// Query keeps names matching it, case-insensitively: a prefix
	// (autocomplete) unless Contains is set.
	Query    string
	Contains bool
	// IncludeCounts fills the counts and TopCategoryID.
	IncludeCounts bool
}

// ErrMergeNeedsTwo: a merge names fewer than two distinct merchants.
var ErrMergeNeedsTwo = errors.New("merge needs two merchants")

// Merchants reads the merchants table. Merchants are created implicitly when
// an expense (or template item) names one that does not exist yet. Every
// method is scoped to the given user.
type Merchants struct {
	DB  *sql.DB
	Now func() time.Time // defaults to time.Now
}

// now returns the current time from m.Now, or the real clock when that is nil.
func (m Merchants) now() time.Time {
	if m.Now != nil {
		return m.Now()
	}
	return time.Now()
}

// List returns the user's merchants sorted by name (case-insensitively),
// filtered and counted as opts asks. It returns at most limit rows, and a
// cursor for the next page ("" on the last one). page asks for a page and userID is whose merchants
// to read.
func (m Merchants) List(ctx context.Context, userID int64, opts ListOptions, page Page) ([]Merchant, string, error) {
	limit, err := page.limit()
	if err != nil {
		return nil, "", err
	}
	where := []string{"m.user_id = ?"}
	args := []any{userID}
	if opts.Query != "" {
		pattern := escapeLike(opts.Query) + "%"
		if opts.Contains {
			pattern = "%" + pattern
		}
		where = append(where, `m.name LIKE ? ESCAPE '\'`)
		args = append(args, pattern)
	}
	if page.Cursor != "" {
		parts, err := decodeCursor(page.Cursor, 1)
		if err != nil {
			return nil, "", err
		}
		// name is COLLATE NOCASE and unique per user, so it alone is a stable key.
		where = append(where, "m.name > ?")
		args = append(args, parts[0])
	}
	args = append(args, limit+1)
	count := "0, 0, 0, 0"
	if opts.IncludeCounts {
		count = `(SELECT count(*) FROM expenses e WHERE e.user_id = m.user_id AND e.merchant_id = m.id),
			(SELECT count(*) FROM template_expense_items t WHERE t.user_id = m.user_id AND t.merchant_id = m.id),
			(SELECT count(*) FROM saved_trends st WHERE st.user_id = m.user_id AND st.merchant_id = m.id),
			COALESCE((SELECT c.category_id FROM expenses c
				WHERE c.user_id = m.user_id AND c.merchant_id = m.id AND c.amount_cents > 0
				GROUP BY c.category_id
				ORDER BY count(*) DESC, max(c.occurred_on || printf('%020d', c.id)) DESC LIMIT 1), 0)`
	}
	rows, err := m.DB.QueryContext(ctx,
		`SELECT m.id, m.name, `+count+` FROM merchants m WHERE `+strings.Join(where, " AND ")+
			` ORDER BY m.name, m.id LIMIT ?`, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	out := []Merchant{}
	for rows.Next() {
		var mer Merchant
		if err := rows.Scan(&mer.ID, &mer.Name, &mer.EntryCount, &mer.TemplateItemCount, &mer.SavedTrendCount, &mer.TopCategoryID); err != nil {
			return nil, "", err
		}
		out = append(out, mer)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	next := ""
	if len(out) > limit {
		out = out[:limit]
		next = encodeCursor(out[limit-1].Name)
	}
	return out, next, nil
}

// Rename gives one of the user's merchants a new name. A name another of
// their merchants has (case-insensitively) is ErrNameTaken: merge instead.
// Changing only the case of its own name is allowed. ErrNotFound means userID has no merchant id.
// The returned merchant has no counts.
func (m Merchants) Rename(ctx context.Context, userID, id int64, name string) (Merchant, error) {
	name, err := cleanMerchantName(name, "name")
	if err != nil {
		return Merchant{}, err
	}
	tx, err := m.DB.BeginTx(ctx, nil)
	if err != nil {
		return Merchant{}, err
	}
	defer tx.Rollback()
	if err := checkMerchants(ctx, tx, userID, []int64{id}); err != nil {
		return Merchant{}, err
	}
	if err := nameFree(ctx, tx, userID, name, []int64{id}); err != nil {
		return Merchant{}, err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE merchants SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND user_id = ?`,
		name, id, userID); err != nil {
		return Merchant{}, mapConstraint(err)
	}
	return Merchant{ID: id, Name: name}, tx.Commit()
}

// Delete removes one of the user's merchants that no expense, refund or
// template expense item uses (else ErrMerchantInUse). Saved trends matching it
// are deleted with it (ON DELETE CASCADE). ErrNotFound means userID has no merchant id.
func (m Merchants) Delete(ctx context.Context, userID, id int64) error {
	tx, err := m.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := checkMerchants(ctx, tx, userID, []int64{id}); err != nil {
		return err
	}
	var inUse bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM expenses WHERE user_id = ? AND merchant_id = ?)
		     OR EXISTS (SELECT 1 FROM template_expense_items WHERE user_id = ? AND merchant_id = ?)`,
		userID, id, userID, id).Scan(&inUse); err != nil {
		return err
	}
	if inUse {
		return ErrMerchantInUse
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM merchants WHERE id = ? AND user_id = ?`, id, userID); err != nil {
		return err
	}
	return tx.Commit()
}

// DismissSuggestion records that two of the user's merchants are not the same,
// so they aren't suggested for a merge again. a and b are their ids, in either order; one that
// isn't userID's is ErrNotFound. Dismissing a pair again changes nothing.
func (m Merchants) DismissSuggestion(ctx context.Context, userID, a, b int64) error {
	tx, err := m.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := checkMerchants(ctx, tx, userID, []int64{a, b}); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT OR IGNORE INTO merchant_suggestion_dismissals (user_id, lower_id, higher_id) VALUES (?, ?, ?)`,
		userID, min(a, b), max(a, b)); err != nil {
		return err
	}
	return tx.Commit()
}

// DismissedSuggestions returns the user's dismissed pairs, lower id first. They are the keys of the
// map, and userID is whose to read.
func (m Merchants) DismissedSuggestions(ctx context.Context, userID int64) (map[[2]int64]bool, error) {
	rows, err := m.DB.QueryContext(ctx,
		`SELECT lower_id, higher_id FROM merchant_suggestion_dismissals WHERE user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[[2]int64]bool{}
	for rows.Next() {
		var p [2]int64
		if err := rows.Scan(&p[0], &p[1]); err != nil {
			return nil, err
		}
		out[p] = true
	}
	return out, rows.Err()
}

// MergeResult is what a merge changed.
type MergeResult struct {
	Merchant           Merchant
	EntriesChanged     int64
	SavedTrendsChanged int64
	UndoID             int64 // for UndoMerge
}

// Merge folds the user's merchants ids[1:] into ids[0] in one transaction:
// every expense, refund, template expense item and saved trend that uses one
// of them moves to the kept merchant, which is renamed to name, and the
// others are deleted. Totals are unchanged. name may be any of the merged
// names (in any case) or a new one no other merchant has (else ErrNameTaken).
// What changed is recorded so UndoMerge can put it back. Every id must belong to userID, else
// ErrNotFound; repeated ids count once, and fewer than two distinct ones is ErrMergeNeedsTwo. The
// result has the kept merchant, without counts, how many expenses, refunds and saved trends moved,
// and the undo id.
func (m Merchants) Merge(ctx context.Context, userID int64, ids []int64, name string) (MergeResult, error) {
	seen := map[int64]bool{}
	var uniq []int64
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			uniq = append(uniq, id)
		}
	}
	if len(uniq) < 2 {
		return MergeResult{}, ErrMergeNeedsTwo
	}
	name, err := cleanMerchantName(name, "name")
	if err != nil {
		return MergeResult{}, err
	}
	tx, err := m.DB.BeginTx(ctx, nil)
	if err != nil {
		return MergeResult{}, err
	}
	defer tx.Rollback()
	if err := checkMerchants(ctx, tx, userID, uniq); err != nil {
		return MergeResult{}, err
	}
	if err := nameFree(ctx, tx, userID, name, uniq); err != nil {
		return MergeResult{}, err
	}
	keep, merged := uniq[0], uniq[1:]
	in, inArgs := inList(merged)
	var res MergeResult
	if res.UndoID, err = m.recordMerge(ctx, tx, userID, keep, merged, name); err != nil {
		return MergeResult{}, err
	}
	for _, u := range []struct {
		table string
		n     *int64
	}{
		{"expenses", &res.EntriesChanged},
		{"template_expense_items", nil},
		{"saved_trends", &res.SavedTrendsChanged},
	} {
		r, err := tx.ExecContext(ctx,
			`UPDATE `+u.table+` SET merchant_id = ? WHERE user_id = ? AND merchant_id IN `+in,
			append([]any{keep, userID}, inArgs...)...)
		if err != nil {
			return MergeResult{}, err
		}
		if u.n != nil {
			if *u.n, err = r.RowsAffected(); err != nil {
				return MergeResult{}, err
			}
		}
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM merchants WHERE user_id = ? AND id IN `+in, append([]any{userID}, inArgs...)...); err != nil {
		return MergeResult{}, err
	}
	// Renamed last, so a merged merchant's name (in another case) is free.
	if _, err := tx.ExecContext(ctx,
		`UPDATE merchants SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND user_id = ?`,
		name, keep, userID); err != nil {
		return MergeResult{}, mapConstraint(err)
	}
	res.Merchant = Merchant{ID: keep, Name: name}
	return res, tx.Commit()
}

// checkMerchants returns ErrNotFound unless every id is one of the user's
// merchants. ids must not repeat. q is the database or a transaction and userID the owner.
func checkMerchants(ctx context.Context, q querier, userID int64, ids []int64) error {
	in, args := inList(ids)
	var n int
	if err := q.QueryRowContext(ctx,
		`SELECT count(*) FROM merchants WHERE user_id = ? AND id IN `+in, append([]any{userID}, args...)...).Scan(&n); err != nil {
		return err
	}
	if n != len(ids) {
		return ErrNotFound
	}
	return nil
}

// nameFree returns ErrNameTaken when a merchant of the user other than those
// in except already has name (case-insensitively). q is the database or a transaction and userID
// the owner.
func nameFree(ctx context.Context, q querier, userID int64, name string, except []int64) error {
	in, args := inList(except)
	var taken bool
	if err := q.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM merchants WHERE user_id = ? AND name = ? AND id NOT IN `+in+`)`,
		append([]any{userID, name}, args...)...).Scan(&taken); err != nil {
		return err
	}
	if taken {
		return ErrNameTaken
	}
	return nil
}

// inList returns "(?, ?, …)" and its arguments for ids. An empty ids gives "()", which matches
// nothing.
func inList(ids []int64) (string, []any) {
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	return "(" + strings.TrimSuffix(strings.Repeat("?, ", len(ids)), ", ") + ")", args
}

// cleanMerchantName trims a merchant name and checks the spec's 1–100
// character limit. field names the request field in errors. It returns s trimmed, or a validation
// error.
func cleanMerchantName(s, field string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", invalid(field, "must not be empty")
	}
	if utf8.RuneCountInString(s) > 100 {
		return "", invalid(field, "must be at most 100 characters")
	}
	return s, nil
}

// resolveMerchant returns the user's merchant with this name, matched
// case-insensitively, creating it (with this spelling) if there is none. name
// must already be cleaned. A new one is inserted in tx for userID, so it goes away if the
// transaction is rolled back.
func resolveMerchant(ctx context.Context, tx *sql.Tx, userID int64, name string) (Merchant, error) {
	var mer Merchant
	// merchants.name is COLLATE NOCASE, so = matches case-insensitively.
	err := tx.QueryRowContext(ctx,
		`SELECT id, name FROM merchants WHERE user_id = ? AND name = ?`, userID, name).Scan(&mer.ID, &mer.Name)
	if err == nil {
		return mer, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return Merchant{}, err
	}
	res, err := tx.ExecContext(ctx, `INSERT INTO merchants (user_id, name) VALUES (?, ?)`, userID, name)
	if err != nil {
		return Merchant{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Merchant{}, err
	}
	return Merchant{ID: id, Name: name}, nil
}

// escapeLike escapes LIKE wildcards so a prefix matches literally. The query must say ESCAPE '\'.
// It returns s without wildcards at either end.
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}
