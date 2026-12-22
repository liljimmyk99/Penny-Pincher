/// A new saved trend (`SavedTrendCreate`). `categoryID` is the match on a
/// category trend and the narrowing category on a merchant or note trend.
struct SavedTrendDraft: Equatable, Sendable {
    var name: String
    var matchType: SavedTrend.MatchType
    var merchantID: String?
    var categoryID: String?
    var matchText: String?
    var splitByCategory: Bool
    var range: TrendRange
    /// `YYYY-MM-DD`, only when `range` is `.since`.
    var sinceDate: String?
    var measure: TrendMeasure

    /// Creates a draft. The caller checks that the fields fit together; nothing is validated here.
    /// - Parameters:
    ///   - name: The trend's name, unique per user.
    ///   - matchType: What the trend matches on.
    ///   - merchantID: The matched merchant, on a merchant trend.
    ///   - categoryID: The matched category on a category trend, or the narrowing category on the
    ///     others.
    ///   - matchText: The text to find in notes, on a note trend.
    ///   - splitByCategory: Whether to chart each category as well.
    ///   - range: The time range; the last 12 months by default.
    ///   - sinceDate: `YYYY-MM-DD`, only when `range` is `.since`.
    ///   - measure: Amount or count.
    init(name: String, matchType: SavedTrend.MatchType, merchantID: String? = nil, categoryID: String? = nil,
         matchText: String? = nil, splitByCategory: Bool = false, range: TrendRange = .last12,
         sinceDate: String? = nil, measure: TrendMeasure) {
        self.name = name
        self.matchType = matchType
        self.merchantID = merchantID
        self.categoryID = categoryID
        self.matchText = matchText
        self.splitByCategory = splitByCategory
        self.range = range
        self.sinceDate = sinceDate
        self.measure = measure
    }
}
