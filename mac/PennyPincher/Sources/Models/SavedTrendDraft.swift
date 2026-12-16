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
