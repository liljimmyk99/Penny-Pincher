import Foundation

/// Which sheet of the workbook a row is on (`ImportSheet`).
enum ImportSheet: String, Equatable, Sendable, CaseIterable {
    case expenses, income
}

/// `ready` will be imported, `problem` will not, `skipped` was left out by the person (`ImportRowStatus`).
enum ImportRowStatus: String, Equatable, Sendable, CaseIterable {
    case ready, problem, skipped
}

/// A row's merchant against the stored merchants (`ImportMerchantMatch`).
struct ImportMerchantMatch: Equatable, Sendable {
    enum Kind: String, Sendable { case exact, similar, new }

    var kind: Kind
    var similar: [String]

    static let new = ImportMerchantMatch(kind: .new, similar: [])
}

/// One checked row of the file (`ImportReviewRow`). Dates are `YYYY-MM-DD`; amounts are cents.
struct ImportReviewRow: Equatable, Identifiable, Sendable {
    var sheet: ImportSheet
    var rowNumber: Int
    var status: ImportRowStatus
    var edited: Bool
    var date: String?
    var category: String?
    var merchant: String?
    var source: String?
    var amountCents: Int?
    var grossCents: Int?
    var grossTaxableCents: Int?
    var netCents: Int?
    var note: String?
    var issues: [ImportIssue]
    var merchantMatch: ImportMerchantMatch
    var possibleDuplicate: Bool

    var id: ImportRowRef { ref }
    var ref: ImportRowRef { ImportRowRef(sheet: sheet, rowNumber: rowNumber) }
}

/// A row's place in the file (`ImportRowRef`).
struct ImportRowRef: Hashable, Sendable {
    var sheet: ImportSheet
    var rowNumber: Int
}

/// The review list's filters (`ImportRowFilter`); all optional.
struct ImportRowFilter: Equatable, Sendable {
    var sheet: ImportSheet?
    var year: Int?
    var month: Int?
    var status: ImportRowStatus?
    var query = ""

    var isEmpty: Bool { self == ImportRowFilter() }
}

/// Which rows an action applies to (`ImportRowTarget`).
enum ImportRowTarget: Equatable, Sendable {
    case rows([ImportRowRef])
    case filter(ImportRowFilter)
}

/// A date change (`ImportDateChange`): an exact date, or a day of the month
/// that keeps each row's own month (clamped to the month's last day).
enum ImportDateChange: Equatable, Sendable {
    case exact(String)
    case dayOfMonth(Int)
}

/// The fields of the rows being changed (`ImportRowChanges`): nil leaves a field as it is.
struct ImportRowChanges: Equatable, Sendable {
    var date: ImportDateChange?
    var category: String?
    var source: String?
    var merchant: String?
    var amountCents: Int?
    var grossCents: Int?
    var grossTaxableCents: Int?
    var netCents: Int?
    /// An empty string clears the note.
    var note: String?

    var isEmpty: Bool { self == ImportRowChanges() }
}

/// One page of the review list.
struct ImportRowPage: Equatable, Sendable {
    var items: [ImportReviewRow]
    var page: Int
    var pageSize: Int
    var total: Int
}

/// One step in the review's edit history (`ImportEditStep`).
struct ImportEditStep: Equatable, Identifiable, Sendable {
    enum Action: String, Sendable { case edit, skip, restore, revert }

    var id: Int
    var action: Action
    var fields: [String]
    var rowsChanged: Int
    var createdAt: Date
    var undone: Bool
}

/// The edit history (`ImportEditHistory`), newest step first.
struct ImportEditHistory: Equatable, Sendable {
    var items: [ImportEditStep]
    var canUndo: Bool
    var canRedo: Bool
    var trimmed: Bool

    static let empty = ImportEditHistory(items: [], canUndo: false, canRedo: false, trimmed: false)
}

/// What an edit, skip, restore, revert, undo or redo did (`ImportEditResult`).
struct ImportEditResult: Equatable, Sendable {
    var matched: Int
    var changed: Int
    var unchanged: Int
    var stillWithProblems: Int
    var history: ImportEditHistory
    var summary: ImportSummary
}
