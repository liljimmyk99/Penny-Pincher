/// Settings › Merchants: the searchable list with entry counts, rename and
/// merge. A protocol so view models can be tested without a server.
protocol MerchantsAPI: Sendable {
    /// Every merchant whose name contains `search` (case-insensitively; all of
    /// them when it is empty), sorted by name, each with its entry count.
    /// - Parameter search: The text to look for.
    /// - Returns: The matching merchants.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func merchantList(search: String) async throws(APIError) -> [MerchantSummary]
    /// Pairs of stored merchants that look alike, without the dismissed ones.
    /// At most 50, those with the most entries first.
    /// - Returns: The pairs.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion]
    /// The pair is never suggested again.
    /// - Parameter ids: The pair's two merchant ids, in either order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func dismissMerchantSuggestion(ids: [String]) async throws(APIError)
    /// Stored names close to `name` by the import review's rules; empty when one matches exactly or none is close.
    /// - Parameter name: The typed name.
    /// - Returns: The close names, for "did you mean".
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func similarMerchants(name: String) async throws(APIError) -> [String]
    /// `name_taken` when another merchant has the name: merge them instead.
    /// - Parameters:
    ///   - id: The merchant.
    ///   - name: The new name. Changing only its case is allowed.
    /// - Returns: The renamed merchant.
    /// - Throws: `APIError`, with `name_taken` or `not_found`, or when the server can't be reached.
    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant
    /// The first id is kept and renamed to `name`; the others' entries move to it.
    /// - Parameters:
    ///   - ids: At least two merchants, the one to keep first.
    ///   - name: One of the merged names, or a new one.
    /// - Returns: The kept merchant, how much moved, and the id that undoes the merge for 10
    ///   minutes.
    /// - Throws: `APIError`, with `name_taken` when a merchant outside the merge has the name.
    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult
    /// Undoes the newest merge: `not_latest_batch`, `name_taken`, `restore_expired` or `not_found`.
    /// - Parameter id: The merge's `undoID`.
    /// - Returns: How many entries and saved trends moved back.
    /// - Throws: `APIError` with one of those codes, or when the server can't be reached.
    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult
    /// Deletes an unused merchant and the saved trends that match it; `merchant_in_use`
    /// when entries or template items use it.
    /// - Parameter id: The merchant.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteMerchant(id: String) async throws(APIError)
}
