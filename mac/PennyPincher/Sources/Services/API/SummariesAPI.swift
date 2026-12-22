/// The monthly and yearly summaries (Summary and Yearly screens). A protocol so
/// view models can be tested without a server.
protocol SummariesAPI: Sendable {
    /// A month's income by source and spending by category, all in integer cents.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The summary, with every source and category, zero-filled.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func monthlySummary(month: String) async throws(APIError) -> MonthlySummary
    /// A year month by month, with category totals and averages, all in integer cents.
    /// - Parameter year: The year.
    /// - Returns: The summary, with all twelve months, zero-filled.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func yearlySummary(year: Int) async throws(APIError) -> YearlySummary
}
