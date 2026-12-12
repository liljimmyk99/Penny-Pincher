package imports

import (
	"sort"
	"strings"
	"unicode"
)

// Merchant match kinds, as in the spec's ImportMerchantMatch.
const (
	MatchExact   = "exact"
	MatchSimilar = "similar"
	MatchNew     = "new"
)

const maxSimilar = 3

// NormalizeMerchant lower-cases a name and drops everything that is not a
// letter or digit, so "Chick fil a", "Chickfila" and "Chick-fil-A" compare equal.
func NormalizeMerchant(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// MatchMerchant compares a typed merchant with the user's stored merchants
// only. exact: a stored name equals it ignoring case (what resolving a
// merchant does). similar: none does, but up to 3 stored names are the same
// after normalizing or a small edit distance away, closest first. new: nothing
// is close.
func MatchMerchant(name string, stored []string) (string, []string) {
	name = strings.TrimSpace(name)
	if name == "" {
		return MatchNew, []string{}
	}
	for _, m := range stored {
		if strings.EqualFold(m, name) {
			return MatchExact, []string{}
		}
	}
	want := []rune(NormalizeMerchant(name))
	if len(want) == 0 {
		return MatchNew, []string{}
	}
	type cand struct {
		name string
		dist int
	}
	var cands []cand
	for _, m := range stored {
		got := []rune(NormalizeMerchant(m))
		if len(got) == 0 {
			continue
		}
		short := min(len(want), len(got))
		limit := min(2, max(1, short/5)) // 1 typo up to 9 letters, 2 beyond
		if abs(len(want)-len(got)) > limit {
			continue
		}
		if d := levenshtein(want, got); d <= limit {
			cands = append(cands, cand{m, d})
		}
	}
	if len(cands) == 0 {
		return MatchNew, []string{}
	}
	sort.Slice(cands, func(i, j int) bool {
		if cands[i].dist != cands[j].dist {
			return cands[i].dist < cands[j].dist
		}
		return strings.ToLower(cands[i].name) < strings.ToLower(cands[j].name)
	})
	out := []string{}
	for _, c := range cands {
		if len(out) == maxSimilar {
			break
		}
		out = append(out, c.name)
	}
	return MatchSimilar, out
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func levenshtein(a, b []rune) int {
	prev := make([]int, len(b)+1)
	cur := make([]int, len(b)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(a); i++ {
		cur[0] = i
		for j := 1; j <= len(b); j++ {
			cost := 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			cur[j] = min(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev, cur = cur, prev
	}
	return prev[len(b)]
}
