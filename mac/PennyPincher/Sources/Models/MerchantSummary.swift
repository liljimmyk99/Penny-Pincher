/// A merchant in Settings › Merchants, with how many expenses and refunds use
/// it (all time).
struct MerchantSummary: Identifiable, Equatable, Hashable, Sendable {
    var id: String
    var name: String
    var entryCount: Int
}

/// What a merge changed (`MerchantMergeResult`): the kept merchant and how many
/// entries and saved trends now use it.
struct MerchantMergeResult: Equatable, Sendable {
    var merchant: Merchant
    var entriesChanged: Int
    var savedTrendsChanged: Int
}
