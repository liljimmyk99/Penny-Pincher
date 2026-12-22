/// Saved trends, custom trends and the per-category monthly totals (Trends
/// screen). A protocol so view models can be tested without a server.
protocol TrendsAPI: Sendable {
    /// In the user's order.
    /// - Returns: The trends.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func savedTrends() async throws(APIError) -> [SavedTrend]
    /// A name already in use answers `name_taken` with a `name` detail.
    /// - Parameter draft: The trend's definition.
    /// - Returns: The saved trend.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createSavedTrend(_ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend
    /// Replaces the whole definition; errors as on create.
    /// - Parameters:
    ///   - id: The trend to change.
    ///   - draft: The new definition; fields it leaves nil are cleared.
    /// - Returns: The updated trend.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateSavedTrend(id: String, _ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend
    /// Deletes a saved trend. No entry changes.
    /// - Parameter id: The trend.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteSavedTrend(id: String) async throws(APIError)
    /// Every month in the range, oldest first, zero-filled (and per category when split).
    /// - Parameter query: The filter and the inclusive date range.
    /// - Returns: The months, and the date of the latest match at any time.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func customTrend(_ query: CustomTrendQuery) async throws(APIError) -> CustomTrend
    /// Monthly totals for every category and for all spending.
    /// - Parameters:
    ///   - year: The year; the year before comes with it.
    ///   - labelID: Count only this spending label's expenses, or nil for everything.
    /// - Returns: Twelve months for each year, in integer cents.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categoryTrends(year: Int, labelID: String?) async throws(APIError) -> CategoryTrends
}
