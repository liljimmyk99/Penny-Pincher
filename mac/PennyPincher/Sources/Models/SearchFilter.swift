import Foundation

/// Which kind of entry a search or edit covers (`SearchKind`).
enum SearchKind: String, Equatable, Hashable, Sendable, CaseIterable {
    case expense, income
}

/// The search's filters (`SearchFilter`); all optional. Amounts are cents.
struct SearchFilter: Equatable, Sendable {
    var query = ""
    var kind: SearchKind?
    var year: Int?
    var month: Int?
    var categoryID: String?
    var sourceID: String?
    var minAmountCents: Int?
    var maxAmountCents: Int?
    var refundsOnly = false
    /// Only expenses carrying this spending label.
    var labelID: String?

    var isEmpty: Bool { self == SearchFilter() }

    /// True when anything narrows the search beyond the text and the type tab.
    var hasFilters: Bool { self != SearchFilter(query: query, kind: kind) }

    /// The filter on another tab, without what that tab doesn't offer: a category and refunds only
    /// belong to Transactions, a source to Incomes.
    /// - Parameter kind: The tab to move to; nil is All, which offers none of the three.
    /// - Returns: A copy for that tab; the text, period and amount range are kept.
    func withKind(_ kind: SearchKind?) -> SearchFilter {
        var next = self
        next.kind = kind
        if kind != .expense {
            next.categoryID = nil
            next.labelID = nil
            next.refundsOnly = false
        }
        if kind != .income { next.sourceID = nil }
        return next
    }

    /// The kinds of entry this filter can match: a category or refunds limit it to expenses, a source to income.
    var matchableKinds: [SearchKind] {
        if let kind { return [kind] }
        if categoryID != nil && sourceID == nil || refundsOnly || labelID != nil { return [.expense] }
        if sourceID != nil && categoryID == nil { return [.income] }
        return SearchKind.allCases
    }
}
