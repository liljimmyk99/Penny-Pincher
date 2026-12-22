/// `GET /v1/trends/custom`: the months of the range (the total), each
/// category's months when split by category, and the latest matching expense.
struct CustomTrend: Equatable, Sendable {
    /// One category's share of a split trend (`CustomTrendSeries`).
    struct Series: Identifiable, Equatable, Sendable {
        var categoryID: String
        /// Over the range, net of refunds.
        var totalCents: Int
        var count: Int
        /// The same months as the total.
        var buckets: [TrendBucket]

        var id: String { categoryID }

        /// The series' figure for the range in the chosen measure.
        /// - Parameter measure: Amount or count.
        /// - Returns: Integer cents net of refunds, or the number of transactions.
        func value(_ measure: TrendMeasure) -> Int {
            measure == .count ? count : totalCents
        }
    }

    /// Every month in the range, oldest first, zero-filled.
    var buckets: [TrendBucket]
    /// Only when split by category: largest total first; categories without matches are left out.
    var series: [Series] = []
    /// `YYYY-MM-DD` of the latest matching expense at any time (refunds excluded), or nil.
    var lastDate: String?
}
