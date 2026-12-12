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

    var isEmpty: Bool { self == SearchFilter() }

    /// The kinds of entry this filter can match: a category or refunds limit it to expenses, a source to income.
    var matchableKinds: [SearchKind] {
        if let kind { return [kind] }
        if categoryID != nil && sourceID == nil || refundsOnly { return [.expense] }
        if sourceID != nil && categoryID == nil { return [.income] }
        return SearchKind.allCases
    }
}
