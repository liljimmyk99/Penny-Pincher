/// A saved custom trend (`SavedTrend`). `matchType` says which of
/// `merchantID`, `categoryID` and `matchText` it matches; a merchant or note
/// trend may also set `categoryID` to narrow it to that category. Deleting the
/// matched merchant or category, or the narrowing category, deletes the trend.
struct SavedTrend: Identifiable, Equatable, Hashable, Sendable {
    enum MatchType: String, CaseIterable, Identifiable, Equatable, Hashable, Sendable {
        case merchant
        case category
        case note

        var id: String { rawValue }
    }

    var id: String
    var name: String
    var matchType: MatchType
    var merchantID: String?
    var categoryID: String?
    var matchText: String?
    /// Charted per category as well (merchant or note trends without a narrowing category).
    var splitByCategory = false
    var range: TrendRange = .last12
    /// `YYYY-MM-DD`, only when `range` is `.since`.
    var sinceDate: String?
    var measure: TrendMeasure
    var sortOrder: Int

    /// The category a merchant or note trend is narrowed to, if any.
    var narrowingCategoryID: String? { matchType == .category ? nil : categoryID }

    /// Does this expense or refund belong to the trend? Mirrors the API's
    /// filter (note text is matched case-insensitively as a substring).
    /// - Parameter expense: The expense or refund to test.
    /// - Returns: True when it matches the merchant, category or note text and, if set, the
    ///   narrowing category.
    func matches(_ expense: Expense) -> Bool {
        if let narrowingCategoryID, expense.categoryID != narrowingCategoryID { return false }
        return switch matchType {
        case .merchant: expense.merchant.id == merchantID
        case .category: expense.categoryID == categoryID
        case .note:
            (expense.note ?? "").localizedLowercase.contains((matchText ?? "").localizedLowercase)
        }
    }

    /// The custom-trend filter for this trend over a date range.
    /// - Parameters:
    ///   - from: The first date of the range, `YYYY-MM-DD`.
    ///   - to: The last date of the range, `YYYY-MM-DD`, inclusive.
    /// - Returns: The query, with only the match fields this trend's type uses.
    func query(from: String, to: String) -> CustomTrendQuery {
        CustomTrendQuery(categoryID: categoryID,
                         merchantID: matchType == .merchant ? merchantID : nil,
                         text: matchType == .note ? matchText : nil, from: from, to: to,
                         splitByCategory: splitByCategory)
    }
}
