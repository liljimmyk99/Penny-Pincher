import Foundation
import Observation

/// What the review needs from the server: the rows and their edits, plus the
/// pickers' categories, income sources and stored merchants.
typealias ImportReviewAPI = ImportsAPI & CategoriesAPI & MerchantsAPI

/// The review list of a checked file (§6.14 "Review before starting", #286):
/// the server-paged rows, selection, filters, Merchants to check, bulk edit,
/// skip, restore, revert and the edit history.
@MainActor
@Observable
final class ImportReviewViewModel {
    static let pageSize = 100
    static let scanPageSize = 200
    /// The most rows one request may name.
    static let maxExplicitRows = 1_000

    @ObservationIgnored private let api: ImportReviewAPI
    let importID: String
    /// Set by `ImportViewModel`: the import's figures changed (footer counts).
    @ObservationIgnored var onSummary: (ImportSummary) -> Void = { _ in }
    /// Set by `ImportViewModel`: reload the import's tiles, By year and problems.
    @ObservationIgnored var onRefresh: () async -> Void = {}
    /// Set by `ImportViewModel`: the server says the import is no longer in review.
    @ObservationIgnored var onWrongStatus: () async -> Void = {}

    private(set) var rows: [ImportReviewRow] = []
    private(set) var total = 0
    private(set) var page = 1
    private(set) var isLoading = false
    private(set) var loadFailed = false
    private(set) var isWorking = false
    /// Shown as an error banner; the selection is kept so the person can retry.
    private(set) var errorMessage: String?
    /// The last action's result, read out by VoiceOver.
    private(set) var resultMessage: String?
    private(set) var history = ImportEditHistory.empty

    private(set) var filter = ImportRowFilter()
    private(set) var selection: Set<ImportRowRef> = []
    /// "Select all N rows matching these filters".
    private(set) var selectsAllMatching = false

    private(set) var categories: [ExpenseCategory] = []
    private(set) var sources: [IncomeSource] = []
    private(set) var storedMerchants: [String] = []
    private(set) var merchantsToCheck: [ImportMerchantToCheck] = []

    /// The open edit sheet, when there is one.
    var draft: ImportEditDraft?
    /// The rows the open sheet edits (an explicit list or the filter).
    private var draftTarget: ImportRowTarget?
    private var draftRows: [ImportReviewRow] = []

    /// Creates the review of one checked import; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads and edits the rows.
    ///   - importID: The import, in `review`.
    init(api: ImportReviewAPI, importID: String) {
        self.api = api
        self.importID = importID
    }

    // MARK: Loading

    /// Loads the first page with the pickers' lists, then the edit history and the merchants to
    /// check.
    func load() async {
        async let lists: Void = loadLists()
        await reload()
        await lists
        await loadHistory()
        await loadMerchantsToCheck()
    }

    /// Loads the categories, sources and merchant names for the pickers. A list that fails keeps
    /// its old value.
    private func loadLists() async {
        categories = (try? await api.categories()) ?? categories
        sources = (try? await api.incomeSources()) ?? sources
        if let merchants = try? await api.merchantList(search: "") { storedMerchants = merchants.map(\.name) }
    }

    /// Loads the current page. When the page no longer exists, it moves to the last one. A failure
    /// shows the failed state.
    func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let result = try await api.listImportRows(id: importID, filter: filter, page: page, pageSize: Self.pageSize)
            rows = result.items
            total = result.total
            loadFailed = false
            let lastPage = max(1, (total + Self.pageSize - 1) / Self.pageSize)
            if page > lastPage {
                page = lastPage
                await reload()
            }
        } catch {
            loadFailed = true
            await handle(error)
        }
    }

    /// Loads the edit history. A failure keeps the old one.
    private func loadHistory() async {
        if let loaded = try? await api.listImportEdits(id: importID) { history = loaded }
    }

    // MARK: Filters and paging

    /// A new filter clears the selection and goes back to the first page.
    /// - Parameter new: The filter to apply; the same one does nothing.
    func setFilter(_ new: ImportRowFilter) async {
        guard new != filter else { return }
        filter = new
        page = 1
        clearSelection()
        await reload()
    }

    /// Narrows the rows to a search text, as a filter change.
    /// - Parameter text: The text; empty shows every row.
    func setSearch(_ text: String) async {
        var next = filter
        next.query = text
        await setFilter(next)
    }

    var pageCount: Int { max(1, (total + Self.pageSize - 1) / Self.pageSize) }

    /// Shows a page. The selection is kept.
    /// - Parameter new: The page number, from 1; kept within the pages there are.
    func goTo(page new: Int) async {
        let clamped = min(max(1, new), pageCount)
        guard clamped != page else { return }
        page = clamped
        await reload()
    }

    // MARK: Selection

    var selectedCount: Int { selectsAllMatching ? total : selection.count }
    var hasSelection: Bool { selectedCount > 0 }

    var pageIsSelected: Bool { !rows.isEmpty && rows.allSatisfy { selection.contains($0.ref) } }

    /// After the page is selected, offer all the rows the filters match.
    var offersSelectAllMatching: Bool { pageIsSelected && !selectsAllMatching && total > rows.count }

    /// Tells whether a row is selected.
    /// - Parameter row: The row.
    /// - Returns: True when it is checked or all matching rows are selected.
    func isSelected(_ row: ImportReviewRow) -> Bool { selectsAllMatching || selection.contains(row.ref) }

    /// Selects or unselects one row. Doing so ends "all matching" and keeps only this page's rows
    /// selected.
    /// - Parameters:
    ///   - row: The row.
    ///   - on: Whether to select it.
    func setSelected(_ row: ImportReviewRow, _ on: Bool) {
        if selectsAllMatching {
            // Unchecking one row leaves "all matching": fall back to the loaded page minus that row.
            selectsAllMatching = false
            selection = Set(rows.map(\.ref))
        }
        if on { selection.insert(row.ref) } else { selection.remove(row.ref) }
    }

    /// Selects or unselects the rows on this page. Rows selected on other pages stay, unless all
    /// matching rows were selected.
    /// - Parameter on: Whether to select them.
    func selectPage(_ on: Bool) {
        selectsAllMatching = false
        if on { selection.formUnion(rows.map(\.ref)) } else { selection.subtract(rows.map(\.ref)) }
    }

    /// Selects every row the filters match, on every page.
    func selectAllMatching() { selectsAllMatching = true }

    /// Selects nothing.
    func clearSelection() {
        selection = []
        selectsAllMatching = false
    }

    /// "3 rows selected" for the selection bar and VoiceOver.
    var selectionText: String { String(localized: "import.rows.selected \(selectedCount)") }

    private var selectionTarget: ImportRowTarget {
        selectsAllMatching ? .filter(filter) : .rows(selection.sorted(by: Self.fileOrder))
    }

    /// Sorts rows as they are in the file: Expenses first, then by row number.
    /// - Parameters:
    ///   - a: A row.
    ///   - b: Another row.
    /// - Returns: True when `a` comes first.
    private static func fileOrder(_ a: ImportRowRef, _ b: ImportRowRef) -> Bool {
        a.sheet == b.sheet ? a.rowNumber < b.rowNumber : a.sheet.rawValue < b.sheet.rawValue
    }

    // MARK: Skip, restore, revert

    /// Leaves the selected rows out of the import.
    func skip() async { await act(.skip, target: selectionTarget) }
    /// Brings the selected rows back into the import.
    func restore() async { await act(.restore, target: selectionTarget) }
    /// Puts the selected rows back to the file's values.
    func revert() async { await act(.revert, target: selectionTarget) }

    /// Leaves one row out of the import.
    /// - Parameter row: The row.
    func skip(row: ImportReviewRow) async { await act(.skip, target: .rows([row.ref])) }
    /// Brings one row back into the import.
    /// - Parameter row: The row.
    func restore(row: ImportReviewRow) async { await act(.restore, target: .rows([row.ref])) }

    /// Runs skip, restore or revert and reports how many rows changed.
    /// - Parameters:
    ///   - action: What to do; `.edit` isn't handled here.
    ///   - target: The rows.
    private func act(_ action: ImportEditStep.Action, target: ImportRowTarget) async {
        let results = await runRequests(target) { target in
            switch action {
            case .skip: try await self.api.skipImportRows(id: self.importID, target: target)
            case .restore: try await self.api.restoreImportRows(id: self.importID, target: target)
            case .revert: try await self.api.revertImportRows(id: self.importID, target: target)
            case .edit: throw APIError.unexpected()
            }
        }
        guard let result = results else { return }
        let verb: (Int, Int) -> String = switch action {
        case .skip: { String(localized: "import.result.skipped \($0) \($1)") }
        case .restore: { String(localized: "import.result.restored \($0) \($1)") }
        default: { String(localized: "import.result.reverted \($0) \($1)") }
        }
        finish(result, message: verb(result.changed, result.unchanged))
    }

    // MARK: Edit sheet

    /// Opens the edit sheet for one row, prefilled with its values.
    /// - Parameter row: The row.
    func edit(row: ImportReviewRow) {
        draftRows = [row]
        draftTarget = .rows([row.ref])
        draft = ImportEditDraft(row: row)
    }

    /// Opens the edit sheet for the selection. A single row is prefilled; rows on both sheets offer
    /// only Date and Note.
    /// - Parameter focus: The field to focus, or nil.
    func editSelected(focus: ImportEditDraft.Field? = nil) {
        guard hasSelection else { return }
        let target = selectionTarget
        let chosen = selectsAllMatching ? rows : rows.filter { selection.contains($0.ref) }
        draftTarget = target
        draftRows = chosen
        if !selectsAllMatching, selection.count == 1, let only = chosen.first {
            var single = ImportEditDraft(row: only)
            single.focus = focus
            draft = single
            return
        }
        let sheets: Set<ImportSheet> = selectsAllMatching ? (filter.sheet.map { [$0] } ?? [.expenses, .income]) : Set(selection.map(\.sheet))
        let scope: ImportEditDraft.Scope = sheets.count > 1 ? .mixed : (sheets.first == .income ? .income : .expenses)
        let months = Set(chosen.compactMap { $0.date.map(CalendarDate.month(of:)) })
        draft = ImportEditDraft(scope: scope, rowCount: selectedCount,
                                maySpanMonths: selectsAllMatching || months.count > 1 || chosen.count < selection.count,
                                focus: focus)
    }

    /// Closes the edit sheet without saving.
    func cancelEdit() {
        draft = nil
        draftTarget = nil
        draftRows = []
    }

    /// Whether a typed merchant name is not stored yet ("creates a new merchant").
    /// - Parameter name: The name as typed.
    /// - Returns: True when it isn't empty and no stored merchant has it, ignoring case.
    func createsMerchant(_ name: String) -> Bool {
        let trimmed = name.trimmingCharacters(in: .whitespaces).lowercased()
        return !trimmed.isEmpty && !storedMerchants.contains { $0.lowercased() == trimmed }
    }

    /// Suggests stored merchants for a typed name: those that start with it first, then those that
    /// contain it.
    /// - Parameter text: The text as typed; empty suggests the first stored merchants.
    /// - Returns: At most eight names.
    func merchantSuggestions(for text: String) -> [String] {
        let needle = text.trimmingCharacters(in: .whitespaces).lowercased()
        guard !needle.isEmpty else { return Array(storedMerchants.prefix(8)) }
        let starts = storedMerchants.filter { $0.lowercased().hasPrefix(needle) }
        let contains = storedMerchants.filter { $0.lowercased().contains(needle) && !$0.lowercased().hasPrefix(needle) }
        return Array((starts + contains).prefix(8))
    }

    /// The date sentence under the Date toggle.
    var datePreview: String? {
        guard let draft else { return nil }
        switch draft.dateMode {
        case .unchanged: return nil
        case .exact:
            guard CalendarDate.isValid(draft.exactDate) else { return nil }
            return String(localized: "import.edit.preview.exact \(draft.rowCount) \(CalendarDate.shortDate(draft.exactDate))")
        case .dayOfMonth:
            return String(localized: "import.edit.preview.day \(draft.rowCount) \(draft.day)")
        }
    }

    /// Sends the sheet's changed fields for its rows. Success closes the sheet; a failure keeps it
    /// open with the message.
    func applyEdit() async {
        guard let draft, let target = draftTarget, draft.canApply else { return }
        let changes = draft.changes
        let results = await runRequests(target, changes: changes) { target in
            try await self.api.editImportRows(id: self.importID, target: target, changes: changes)
        }
        guard let result = results else { return }
        cancelEdit()
        finish(result, message: String(localized: "import.result.updated \(result.changed) \(result.stillWithProblems)"))
    }

    /// Map to…: selects every row with that problem and opens the sheet on the field.
    /// - Parameter code: The issue's code. `unknown_income_source` maps the source; anything else
    ///   maps the category.
    func mapProblem(code: String) async {
        let field: ImportEditDraft.Field = code == "unknown_income_source" ? .source : .category
        let all = await loadAllRows(sheet: field == .source ? .income : .expenses, status: .problem)
        let matching = all.filter { row in row.issues.contains { $0.code == code } }
        guard !matching.isEmpty else { return }
        selectsAllMatching = false
        selection = Set(matching.map(\.ref))
        draftRows = matching
        draftTarget = .rows(matching.map(\.ref).sorted(by: Self.fileOrder))
        draft = ImportEditDraft(scope: field == .source ? .income : .expenses, rowCount: matching.count,
                                maySpanMonths: true, focus: field)
    }

    // MARK: Merchants to check

    /// Groups the Expenses rows whose merchant no stored one matches exactly, by spelling, ignoring
    /// case. Skipped rows are left out.
    func loadMerchantsToCheck() async {
        let all = await loadAllRows(sheet: .expenses, status: nil)
        var order: [String] = []
        var groups: [String: ImportMerchantToCheck] = [:]
        for row in all where row.status != .skipped {
            guard let name = row.merchant?.trimmingCharacters(in: .whitespaces), !name.isEmpty,
                  row.merchantMatch.kind != .exact else { continue }
            let key = name.lowercased()
            if groups[key] == nil {
                order.append(key)
                groups[key] = ImportMerchantToCheck(spelling: name, rows: [], suggestion: row.merchantMatch.similar.first)
            }
            groups[key]?.rows.append(row.ref)
        }
        merchantsToCheck = order.compactMap { groups[$0] }
    }

    /// Gives every row of a spelling a stored merchant.
    /// - Parameters:
    ///   - merchant: The stored merchant's name.
    ///   - item: The spelling and its rows.
    func useMerchant(_ merchant: String, for item: ImportMerchantToCheck) async {
        let results = await runRequests(.rows(item.rows), changes: ImportRowChanges(merchant: merchant)) { target in
            try await self.api.editImportRows(id: self.importID, target: target, changes: ImportRowChanges(merchant: merchant))
        }
        guard let result = results else { return }
        finish(result, message: String(localized: "import.result.updated \(result.changed) \(result.stillWithProblems)"))
    }

    // MARK: History

    var canUndo: Bool { history.canUndo && !isWorking }
    var canRedo: Bool { history.canRedo && !isWorking }

    /// Takes back the review's last step.
    func undo() async {
        guard canUndo else { return }
        await step { try await self.api.undoImportEdit(id: self.importID) }
    }

    /// Repeats the step undone last.
    func redo() async {
        guard canRedo else { return }
        await step { try await self.api.redoImportEdit(id: self.importID) }
    }

    /// Runs an undo or redo and reports how many rows changed.
    /// - Parameter call: The request.
    private func step(_ call: @escaping () async throws -> ImportEditResult) async {
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            let result = try await call()
            finish(result, message: String(localized: "import.result.stepRestored \(result.changed)"))
        } catch {
            await handle(error)
        }
    }

    // MARK: Plumbing

    /// Sends the request(s) a target needs (an explicit list is split per sheet
    /// and into groups of 1,000; an all-matching edit needs a sheet) and adds
    /// up their results. Nil when one failed (its message is set).
    /// - Parameters:
    ///   - target: The rows, listed or by filter.
    ///   - changes: The fields being set, or nil when no field is (skip, restore, revert).
    ///   - send: Sends one request.
    /// - Returns: The added-up result, with the last request's history and summary. After a
    ///   failure, earlier requests stay applied.
    private func runRequests(
        _ target: ImportRowTarget, changes: ImportRowChanges? = nil,
        _ send: @escaping (ImportRowTarget) async throws -> ImportEditResult
    ) async -> ImportEditResult? {
        guard !isWorking else { return nil }
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        var targets: [ImportRowTarget] = []
        switch target {
        case .rows(let refs):
            for sheet in ImportSheet.allCases {
                let ofSheet = refs.filter { $0.sheet == sheet }
                for start in stride(from: 0, to: ofSheet.count, by: Self.maxExplicitRows) {
                    targets.append(.rows(Array(ofSheet[start..<min(start + Self.maxExplicitRows, ofSheet.count)])))
                }
            }
        case .filter(let filter):
            // Editing row fields needs one sheet; Skip, Restore and Revert may span both.
            if changes != nil, filter.sheet == nil {
                targets = ImportSheet.allCases.map { var one = filter; one.sheet = $0; return .filter(one) }
            } else {
                targets = [.filter(filter)]
            }
        }
        var combined: ImportEditResult?
        do {
            for target in targets {
                let result = try await send(target)
                if var total = combined {
                    total.matched += result.matched
                    total.changed += result.changed
                    total.unchanged += result.unchanged
                    total.stillWithProblems += result.stillWithProblems
                    total.history = result.history
                    total.summary = result.summary
                    combined = total
                } else {
                    combined = result
                }
            }
        } catch {
            if let combined { apply(combined) }
            await handle(error)
            return nil
        }
        return combined
    }

    /// Takes over the history and the import's new counts.
    /// - Parameter result: What the server did.
    private func apply(_ result: ImportEditResult) {
        history = result.history
        onSummary(result.summary)
    }

    /// Ends an action that worked: shows its result, clears the selection, and reloads the rows,
    /// the import and the merchants to check.
    /// - Parameters:
    ///   - result: What the server did.
    ///   - message: The localized result.
    private func finish(_ result: ImportEditResult, message: String) {
        apply(result)
        resultMessage = message
        clearSelection()
        Task {
            await reload()
            await onRefresh()
            await loadMerchantsToCheck()
        }
    }

    /// Reads every row of a sheet, `scanPageSize` at a time (the API has no aggregates).
    /// Stops early, with what it has, when a page fails.
    /// - Parameters:
    ///   - sheet: The sheet to read.
    ///   - status: Only rows in this status, or nil for all.
    /// - Returns: The rows, in file order.
    private func loadAllRows(sheet: ImportSheet, status: ImportRowStatus?) async -> [ImportReviewRow] {
        var all: [ImportReviewRow] = []
        var scanFilter = ImportRowFilter()
        scanFilter.sheet = sheet
        scanFilter.status = status
        var next = 1
        while true {
            guard let result = try? await api.listImportRows(id: importID, filter: scanFilter, page: next, pageSize: Self.scanPageSize) else { break }
            all += result.items
            if all.count >= result.total || result.items.isEmpty { break }
            next += 1
        }
        return all
    }

    /// Shows an error. When the import has left review, the Import screen follows the server.
    /// - Parameter error: What the request threw.
    private func handle(_ error: Error) async {
        guard let error = error as? APIError else {
            errorMessage = String(localized: "import.error.save")
            return
        }
        errorMessage = error.message
        if error.code == "import_wrong_status" { await onWrongStatus() }
    }

    /// Closes the error banner.
    func dismissError() { errorMessage = nil }
    /// Clears the last action's result.
    func dismissResult() { resultMessage = nil }
}
