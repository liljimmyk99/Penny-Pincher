/// Saved trends, custom trends and the per-category monthly totals (Trends
/// screen). A protocol so view models can be tested without a server.
protocol TrendsAPI: Sendable {
    /// In the user's order.
    func savedTrends() async throws(APIError) -> [SavedTrend]
    /// A name already in use answers `name_taken` with a `name` detail.
    func createSavedTrend(_ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend
    /// Replaces the whole definition; errors as on create.
    func updateSavedTrend(id: String, _ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend
    func deleteSavedTrend(id: String) async throws(APIError)
    /// Every month in the range, oldest first, zero-filled (and per category when split).
    func customTrend(_ query: CustomTrendQuery) async throws(APIError) -> CustomTrend
    func categoryTrends(year: Int) async throws(APIError) -> CategoryTrends
}
