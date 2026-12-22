import Foundation

/// Which entries a bulk edit changes (`BulkEditTarget`): the chosen entries, or everything a filter matches.
enum BulkEditTarget: Equatable, Sendable {
    case entries([SearchRef])
    case filter(SearchFilter)
}

/// The fields to set (`BulkEditChanges`); nil leaves a field as it is. Amounts are the size of the amount.
struct BulkEditChanges: Equatable, Sendable {
    var date: ImportDateChange?
    var categoryID: String?
    var sourceID: String?
    var merchant: String?
    var amountCents: Int?
    var grossCents: Int?
    var grossTaxableCents: Int?
    var netCents: Int?
    /// An empty string clears the note.
    var note: String?
    var addLabelIDs: [String]?
    var removeLabelIDs: [String]?

    var isEmpty: Bool { self == BulkEditChanges() }
}

/// One entry's values on one side of an edit (`BulkEditEntryValues`).
struct BulkEditValues: Equatable, Sendable {
    var date: String
    var note: String
    var confirmed: Bool
    var categoryID: String?
    var merchant: String?
    var amountCents: Int?
    var incomeSourceID: String?
    var grossCents: Int?
    var grossTaxableCents: Int?
    var netCents: Int?
    var labelIDs: [String] = []
}

/// An entry before and after an edit (`BulkEditItem`).
struct BulkEditItem: Equatable, Identifiable, Sendable {
    var kind: SearchKind
    var entryID: String
    var before: BulkEditValues
    var after: BulkEditValues

    var id: SearchRef { SearchRef(kind: kind, id: entryID) }
}

/// An entry that would fail the checks (`BulkEditProblem`).
struct BulkEditProblem: Equatable, Identifiable, Sendable {
    var kind: SearchKind
    var entryID: String
    var column: String
    var code: String
    var message: String

    var id: String { "\(kind.rawValue):\(entryID):\(column):\(code)" }
}

/// One stored edit (`BulkEditBatch`).
struct BulkEditBatch: Equatable, Identifiable, Sendable {
    var id: String
    var createdAt: Date
    var fields: [String]
    var entriesChanged: Int
    var undone: Bool
    var isDelete = false
}

/// The latest edits, newest first (`BulkEditHistory`).
struct BulkEditHistory: Equatable, Sendable {
    var items: [BulkEditBatch]
    var canUndo: Bool
    var canRedo: Bool

    static let empty = BulkEditHistory(items: [], canUndo: false, canRedo: false)

    /// The newest edit that is not undone: the one Undo takes back.
    var undoable: BulkEditBatch? { items.first { !$0.undone } }
    /// The edit undone last: the one Redo puts back. The server keeps at most one.
    var redoable: BulkEditBatch? { canRedo ? items.first { $0.undone } : nil }
}

/// A preview or an applied edit (`BulkEditResult`).
struct BulkEditResult: Equatable, Sendable {
    var dryRun: Bool
    var matched: Int
    var changed: Int
    var unchanged: Int
    var createdMerchants: [String]
    var items: [BulkEditItem]
    var problems: [BulkEditProblem]
    var batch: BulkEditBatch?
    var history: BulkEditHistory?
    /// Only for a delete.
    var deletion: BulkDeletion?
}

/// What a delete removed or, in a preview, would remove (`BulkDeletion`).
struct BulkDeletion: Equatable, Sendable {
    var expenseCount = 0
    var expenseCents = 0
    var refundCount = 0
    var refundCents = 0
    var incomeCount = 0
    var grossCents = 0
    var grossTaxableCents = 0
    var netCents = 0
    /// Refunds that stay but lose their link to a deleted expense.
    var unlinkedRefunds = 0

    var count: Int { expenseCount + refundCount + incomeCount }
}

/// What undo or redo did (`BulkEditUndoResult`).
struct BulkEditUndoResult: Equatable, Sendable {
    var restored: Int
    var skipped: Int
    var history: BulkEditHistory
}
