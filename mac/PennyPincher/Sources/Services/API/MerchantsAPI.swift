/// Settings › Merchants: the searchable list with entry counts, rename and
/// merge. A protocol so view models can be tested without a server.
protocol MerchantsAPI: Sendable {
    /// Every merchant whose name contains `search` (case-insensitively; all of
    /// them when it is empty), sorted by name, each with its entry count.
    func merchantList(search: String) async throws(APIError) -> [MerchantSummary]
    /// Pairs of stored merchants that look alike, without the dismissed ones.
    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion]
    /// The pair is never suggested again.
    func dismissMerchantSuggestion(ids: [String]) async throws(APIError)
    /// Stored names close to `name` by the import review's rules; empty when one matches exactly or none is close.
    func similarMerchants(name: String) async throws(APIError) -> [String]
    /// `name_taken` when another merchant has the name: merge them instead.
    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant
    /// The first id is kept and renamed to `name`; the others' entries move to it.
    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult
    /// Undoes the newest merge: `not_latest_batch`, `name_taken`, `restore_expired` or `not_found`.
    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult
    /// Deletes an unused merchant and the saved trends that match it; `merchant_in_use`
    /// when entries or template items use it.
    func deleteMerchant(id: String) async throws(APIError)
}
