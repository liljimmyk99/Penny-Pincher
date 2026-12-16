/// A merchant in Settings › Merchants, with how many expenses and refunds use
/// it (all time).
struct MerchantSummary: Identifiable, Equatable, Hashable, Sendable {
    var id: String
    var name: String
    var entryCount: Int
    /// Template expense items that use it.
    var templateItemCount = 0
    /// Saved trends that match it (deleted with it).
    var savedTrendCount = 0

    /// Only a merchant no entry or template item uses can be deleted.
    var isInUse: Bool { entryCount + templateItemCount > 0 }
}

/// Two stored merchants that look like the same one, the one with more entries first.
struct MerchantSuggestion: Identifiable, Equatable, Sendable {
    var first: MerchantSummary
    var second: MerchantSummary

    var id: String { "\(first.id) \(second.id)" }
    var ids: [String] { [first.id, second.id] }
}

/// What a merge changed (`MerchantMergeResult`): the kept merchant and how many
/// entries and saved trends now use it.
struct MerchantMergeResult: Equatable, Sendable {
    var merchant: Merchant
    var entriesChanged: Int
    var savedTrendsChanged: Int
    /// Names this merge for undo, for 10 minutes.
    var undoID: String
}

/// What undoing a merge moved back (`MerchantMergeUndoResult`).
struct MerchantMergeUndoResult: Equatable, Sendable {
    var entriesChanged: Int
    var savedTrendsChanged: Int
}
