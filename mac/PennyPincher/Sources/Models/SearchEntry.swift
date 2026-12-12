import Foundation

/// One search result (`SearchEntry`): an expense (a refund has a negative amount) or an income entry.
struct SearchEntry: Equatable, Identifiable, Sendable {
    var kind: SearchKind
    var entryID: String
    var date: String
    var note: String
    var confirmed: Bool
    var categoryID: String?
    var merchant: String?
    var amountCents: Int?
    var incomeSourceID: String?
    var incomeSourceName: String?
    var grossCents: Int?
    var grossTaxableCents: Int?
    var netCents: Int?
    /// On a linked refund, the expense it refunds.
    var refundedExpenseID: String?
    var merchantID: String?

    var ref: SearchRef { SearchRef(kind: kind, id: entryID) }
    var id: SearchRef { ref }
    var isRefund: Bool { kind == .expense && (amountCents ?? 0) < 0 }
}

/// An entry's identity: ids are only unique per kind.
struct SearchRef: Hashable, Sendable {
    var kind: SearchKind
    var id: String
}

/// A stored merchant matching the search text (`SearchMerchant`).
struct SearchMerchant: Equatable, Identifiable, Sendable {
    var id: String
    var name: String
    var entries: Int
    var totalCents: Int
}

/// Per-kind counts, over every page and ignoring the type filter (`SearchCounts`).
struct SearchCounts: Equatable, Sendable {
    var expenses: Int
    var income: Int
    var total: Int

    static let zero = SearchCounts(expenses: 0, income: 0, total: 0)
}

/// One page of results (`SearchResult`).
struct SearchPage: Equatable, Sendable {
    var items: [SearchEntry]
    var nextCursor: String?
    var counts: SearchCounts
    var merchants: [SearchMerchant]
}
