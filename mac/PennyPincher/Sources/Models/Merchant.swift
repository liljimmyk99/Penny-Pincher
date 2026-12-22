/// A merchant, stored per user and matched case-insensitively.
struct Merchant: Identifiable, Equatable, Hashable, Sendable {
    var id: String
    var name: String
    /// Only autocomplete asks for these: how many expenses and refunds use it,
    /// and its usual category (nil with no expenses).
    var entryCount: Int?
    var topCategoryID: String?

    /// "Merchant · Category · N entries", leaving out what isn't known.
    /// - Parameter categories: The user's categories, to name the usual one.
    /// - Returns: The label; just the name when the count and usual category are unknown.
    func suggestionLabel(categories: [ExpenseCategory]) -> String {
        [name, categories.first { $0.id == topCategoryID }?.name,
         entryCount.map { String(localized: "merchant.suggestion.entries \($0)") }]
            .compactMap { $0 }.joined(separator: " · ")
    }
}
