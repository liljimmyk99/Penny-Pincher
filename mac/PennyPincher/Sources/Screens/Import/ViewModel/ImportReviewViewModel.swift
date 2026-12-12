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

    init(api: ImportReviewAPI, importID: String) {
        self.api = api
        self.importID = importID
    }

    // MARK: Loading

    func load() async {
        async let lists: Void = loadLists()
        await reload()
        await lists
        await loadHistory()
        await loadMerchantsToCheck()
    }

    private func loadLists() async {
        categories = (try? await api.categories()) ?? categories
        sources = (try? await api.incomeSources()) ?? sources
        if let merchants = try? await api.merchantList(search: "") { storedMerchants = merchants.map(\.name) }
    }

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

    private func loadHistory() async {
        if let loaded = try? await api.listImportEdits(id: importID) { history = loaded }
    }

    // MARK: Filters and paging

    /// A new filter clears the selection and goes back to the first page.
    func setFilter(_ new: ImportRowFilter) async {
        guard new != filter else { return }
        filter = new
        page = 1
        clearSelection()
        await reload()
    }

    func setSearch(_ text: String) async {
        var next = filter
        next.query = text
        await setFilter(next)
    }

    var pageCount: Int { max(1, (total + Self.pageSize - 1) / Self.pageSize) }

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

    func isSelected(_ row: ImportReviewRow) -> Bool { selectsAllMatching || selection.contains(row.ref) }

    func setSelected(_ row: ImportReviewRow, _ on: Bool) {
        if selectsAllMatching {
            // Unchecking one row leaves "all matching": fall back to the loaded page minus that row.
            selectsAllMatching = false
            selection = Set(rows.map(\.ref))
        }
        if on { selection.insert(row.ref) } else { selection.remove(row.ref) }
    }

    func selectPage(_ on: Bool) {
        selectsAllMatching = false
        if on { selection.formUnion(rows.map(\.ref)) } else { selection.subtract(rows.map(\.ref)) }
    }

    func selectAllMatching() { selectsAllMatching = true }

    func clearSelection() {
        selection = []
        selectsAllMatching = false
    }

    /// "3 rows selected" for the selection bar and VoiceOver.
    var selectionText: String { String(localized: "import.rows.selected \(selectedCount)") }

    private var selectionTarget: ImportRowTarget {
        selectsAllMatching ? .filter(filter) : .rows(selection.sorted(by: Self.fileOrder))
    }

    private static func fileOrder(_ a: ImportRowRef, _ b: ImportRowRef) -> Bool {
        a.sheet == b.sheet ? a.rowNumber < b.rowNumber : a.sheet.rawValue < b.sheet.rawValue
    }

    // MARK: Skip, restore, revert

    func skip() async { await act(.skip, target: selectionTarget) }
    func restore() async { await act(.restore, target: selectionTarget) }
    func revert() async { await act(.revert, target: selectionTarget) }

    func skip(row: ImportReviewRow) async { await act(.skip, target: .rows([row.ref])) }
    func restore(row: ImportReviewRow) async { await act(.restore, target: .rows([row.ref])) }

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

    func edit(row: ImportReviewRow) {
        draftRows = [row]
        draftTarget = .rows([row.ref])
        draft = ImportEditDraft(row: row)
    }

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

    func cancelEdit() {
        draft = nil
        draftTarget = nil
        draftRows = []
    }

    /// Whether a typed merchant name is not stored yet ("creates a new merchant").
    func createsMerchant(_ name: String) -> Bool {
        let trimmed = name.trimmingCharacters(in: .whitespaces).lowercased()
        return !trimmed.isEmpty && !storedMerchants.contains { $0.lowercased() == trimmed }
    }

    /// Stored merchants that contain the typed text, first.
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

    func undo() async {
        guard canUndo else { return }
        await step { try await self.api.undoImportEdit(id: self.importID) }
    }

    func redo() async {
        guard canRedo else { return }
        await step { try await self.api.redoImportEdit(id: self.importID) }
    }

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

    private func apply(_ result: ImportEditResult) {
        history = result.history
        onSummary(result.summary)
    }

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

    private func handle(_ error: Error) async {
        guard let error = error as? APIError else {
            errorMessage = String(localized: "import.error.save")
            return
        }
        errorMessage = error.message
        if error.code == "import_wrong_status" { await onWrongStatus() }
    }

    func dismissError() { errorMessage = nil }
    func dismissResult() { resultMessage = nil }
}
