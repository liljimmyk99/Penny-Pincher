/// A spending label (§6.18). Named to stay clear of SwiftUI's `Label`.
struct SpendingLabel: Identifiable, Equatable, Hashable, Sendable {
    var id: String
    var name: String
    /// How many expenses carry it.
    var expenseCount: Int
}

/// One label's share of a category (`LabelCategory`).
struct LabelCategoryTotal: Identifiable, Equatable, Sendable {
    var categoryID: String
    var totalCents: Int
    var expenseCount: Int

    var id: String { categoryID }
}
