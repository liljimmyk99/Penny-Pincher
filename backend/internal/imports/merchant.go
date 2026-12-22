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

const (
	maxSimilar = 3
	maxTypos   = 2
)

// NormalizeMerchant lower-cases a name and drops everything that is not a
// letter or digit, so "Chick fil a", "Chickfila" and "Chick-fil-A" compare equal. The result is
// empty when s has neither.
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
// is close. name is trimmed first; an empty one is new. It returns the match kind and the similar
// names, which are an empty slice, not nil, for the other two kinds.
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
		if d, ok := near(want, []rune(NormalizeMerchant(m))); ok {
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

// near reports whether two normalized names are close enough to be the same
// merchant, and their edit distance. a and b must already be normalized; an empty one is never
// close. The distance only means something when the answer is true.
func near(a, b []rune) (int, bool) {
	if len(a) == 0 || len(b) == 0 {
		return 0, false
	}
	limit := min(maxTypos, max(1, min(len(a), len(b))/5)) // 1 typo up to 9 letters, 2 beyond
	if abs(len(a)-len(b)) > limit {
		return 0, false
	}
	d := levenshtein(a, b)
	return d, d <= limit
}

// SimilarPairs returns the index pairs (lower first) of names that are close
// by MatchMerchant's rule, including ones that normalize identically. Each pair appears once, in no
// set order.
func SimilarPairs(names []string) [][2]int {
	norm := make([][]rune, len(names))
	byLen := make([]int, len(names))
	for i, n := range names {
		norm[i], byLen[i] = []rune(NormalizeMerchant(n)), i
	}
	sort.Slice(byLen, func(i, j int) bool { return len(norm[byLen[i]]) < len(norm[byLen[j]]) })
	var out [][2]int
	for x, i := range byLen {
		for _, j := range byLen[x+1:] {
			if len(norm[j])-len(norm[i]) > maxTypos {
				break
			}
			if _, ok := near(norm[i], norm[j]); ok {
				out = append(out, [2]int{min(i, j), max(i, j)})
			}
		}
	}
	return out
}

// abs returns the absolute value of n.
func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

// levenshtein returns the edit distance between a and b: the fewest inserted, deleted or replaced
// runes that turn one into the other.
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
