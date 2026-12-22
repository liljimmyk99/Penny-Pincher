import Foundation
import Observation

/// What the search screen needs: the search and edits, plus the pickers' categories, income sources and merchants.
typealias SearchScreenAPI = SearchAPI & CategoriesAPI & MerchantsAPI & EntriesAPI

/// Search and bulk edit (§6.16, #296): the cursor-paged results, filters,
/// selection, the edit sheet with its preview, and the edit history.
@MainActor
@Observable
final class SearchViewModel {
    static let pageSize = 50

    @ObservationIgnored private let api: SearchScreenAPI
    /// Set in Settings › Merchants: the entries are this merchant's, all of them, instead of a search.
    @ObservationIgnored private let merchantID: String?
    /// Set by `Workspace`: entries changed (an edit, undo or redo), so other screens reload.
    @ObservationIgnored var onEntriesChanged: () -> Void = {}
    @ObservationIgnored private var searchGeneration = 0
    @ObservationIgnored private var previewGeneration = 0

    private(set) var entries: [SearchEntry] = []
    private(set) var counts = SearchCounts.zero
    private(set) var merchants: [SearchMerchant] = []
    private(set) var nextCursor: String?
    private(set) var isLoading = false
    private(set) var loadFailed = false
    private(set) var hasSearched = false
    private(set) var isWorking = false
    /// Shown as an error banner; the selection is kept so the person can retry.
    private(set) var errorMessage: String?
    /// The last action's result, read out by VoiceOver.
    private(set) var resultMessage: String?
    /// The edit just applied, while Undo is offered in the banner.
    private(set) var lastApplied: BulkEditBatch?
    private(set) var history = BulkEditHistory.empty

    private(set) var filter = SearchFilter()
    /// The results' order; the server sorts every match, so it holds across Load more.
    private(set) var sort = SearchSort.newestFirst
    private(set) var selection = SearchSelection.empty

    private(set) var categories: [ExpenseCategory] = []
    private(set) var sources: [IncomeSource] = []
    private(set) var labels: [SpendingLabel] = []
    private(set) var storedMerchants: [String] = []

    /// One row's edit, in the month view's editors.
    var expenseEditor: ExpenseEditorViewModel?
    var incomeEditor: IncomeEditorViewModel?

    /// The import review's near matches for the typed merchant.
    private(set) var similarMerchants: [String] = []

    /// The open bulk edit sheet, and its dry run.
    var draft: BulkEditDraft?
    private(set) var preview: BulkEditResult?
    private(set) var previewError: String?
    private(set) var isPreviewing = false
    @ObservationIgnored private var draftTarget: BulkEditTarget?

    /// The delete confirmation, built from its dry run.
    private(set) var pendingDeletion: PendingDeletion?

    /// ⌘F: the toolbar search field should take the keyboard (the view clears it once it has).
    var wantsFocus = false

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Searches, edits and deletes entries, and fills the pickers.
    ///   - merchantID: Lists every expense and refund of this merchant instead of searching.
    init(api: SearchScreenAPI, merchantID: String? = nil) {
        self.api = api
        self.merchantID = merchantID
    }

    /// Asks the view to focus the search field.
    func requestFocus() { wantsFocus = true }

    // MARK: Loading

    /// Loads the results together with the pickers' lists and the edit history.
    func load() async {
        async let lists: Void = loadLists()
        async let hist: Void = loadHistory()
        await runSearch()
        await lists
        await hist
    }

    /// Loads the categories, sources and merchant names. A list that fails keeps its old value.
    private func loadLists() async {
        categories = (try? await api.categories()) ?? categories
        sources = (try? await api.incomeSources()) ?? sources
        labels = (try? await api.labels()) ?? labels
        if let merchants = try? await api.merchantList(search: "") { storedMerchants = merchants.map(\.name) }
    }

    /// Loads the edit history. A failure keeps the old one.
    func loadHistory() async {
        if let loaded = try? await api.listBulkEdits() { history = loaded }
    }

    /// Runs the search from the first page. A newer search wins over one still loading.
    /// - Parameter keep: Load pages until this many entries show, so a reload keeps the place; 0
    ///   loads one page.
    func runSearch(keepingLoaded keep: Int = 0) async {
        searchGeneration += 1
        let generation = searchGeneration
        isLoading = true
        defer { if generation == searchGeneration { isLoading = false } }
        do {
            if let merchantID {
                let found = try await api.expenses(ExpenseQuery(merchantID: merchantID)).map(SearchEntry.init(expense:))
                guard generation == searchGeneration else { return }
                entries = sorted(found)
                counts = SearchCounts(expenses: found.count, income: 0, total: found.count)
                loadFailed = false
                hasSearched = true
                dropSelectionOfMissing()
                return
            }
            var page = try await api.searchEntries(filter, sort: sort, cursor: nil, limit: Self.pageSize)
            var items = page.items
            // After an edit, reload as many pages as were showing so scroll position and context stay.
            while items.count < keep, let cursor = page.nextCursor {
                page = try await api.searchEntries(filter, sort: sort, cursor: cursor, limit: Self.pageSize)
                items += page.items
            }
            guard generation == searchGeneration else { return }
            entries = items
            counts = page.counts
            merchants = page.merchants
            nextCursor = page.nextCursor
            loadFailed = false
            hasSearched = true
            dropSelectionOfMissing()
        } catch {
            guard generation == searchGeneration else { return }
            loadFailed = true
            hasSearched = true
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.load")
        }
    }

    /// Sorts a merchant's entries as the server sorts a search: entries without a note come last, and
    /// ties are newest first.
    /// - Parameter found: The entries, newest first.
    /// - Returns: The entries in the order of `sort`.
    private func sorted(_ found: [SearchEntry]) -> [SearchEntry] {
        /// Compares two entries by the sorted column, ascending.
        /// - Parameters:
        ///   - lhs: One entry.
        ///   - rhs: The other.
        /// - Returns: Their order; the same for the name, which every entry shares.
        func compare(_ lhs: SearchEntry, _ rhs: SearchEntry) -> ComparisonResult {
            switch sort.key {
            case .date: lhs.date.compare(rhs.date)
            case .name: .orderedSame
            case .category: categoryName(for: lhs).localizedCaseInsensitiveCompare(categoryName(for: rhs))
            case .note: lhs.note.localizedCaseInsensitiveCompare(rhs.note)
            case .amount: KeyPathComparator(\SearchEntry.amountCents).compare(lhs, rhs)
            }
        }
        return found.enumerated().sorted { lhs, rhs in
            if sort.key == .note, lhs.element.note.isEmpty != rhs.element.note.isEmpty { return rhs.element.note.isEmpty }
            let result = compare(lhs.element, rhs.element)
            if result == .orderedSame { return lhs.offset < rhs.offset }
            return (result == .orderedAscending) == (sort.order == .forward)
        }.map(\.element)
    }

    /// Adds the next page to the results. Does nothing on the last page or while loading; an answer
    /// for an older search is dropped.
    func loadMore() async {
        guard let cursor = nextCursor, !isLoading else { return }
        let generation = searchGeneration
        isLoading = true
        defer { if generation == searchGeneration { isLoading = false } }
        do {
            let page = try await api.searchEntries(filter, sort: sort, cursor: cursor, limit: Self.pageSize)
            guard generation == searchGeneration else { return }
            let known = Set(entries.map(\.ref))
            entries += page.items.filter { !known.contains($0.ref) }
            nextCursor = page.nextCursor
            counts = page.counts
        } catch {
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.load")
        }
    }

    // MARK: Filters

    /// A new filter clears the selection.
    /// - Parameter new: The filter; the same one does nothing.
    func setFilter(_ new: SearchFilter) async {
        guard new != filter else { return }
        filter = new
        selection.clear()
        await runSearch()
    }

    /// A column heading's click. Sorting keeps the selection.
    /// - Parameter order: The table's sort order; only the first is used.
    func setSort(_ order: [SearchSort]) async {
        guard let new = order.first, new != sort else { return }
        sort = new
        await runSearch()
    }

    /// Searches for a text, keeping the other filters.
    /// - Parameter text: The search text.
    func setQuery(_ text: String) async {
        var next = filter
        next.query = text
        await setFilter(next)
    }

    /// Clears the filters, keeping the text and the type tab.
    func clearFilters() async { await setFilter(SearchFilter(query: filter.query, kind: filter.kind)) }

    /// "Any time", "2026", "March 2026" or "March, any year".
    var periodLabel: String {
        switch (filter.year, filter.month) {
        case let (year?, month?): String(localized: "search.period.monthYear \(Self.monthName(month)) \(String(year))")
        case let (year?, nil): String(year)
        case let (nil, month?): String(localized: "search.period.monthAnyYear \(Self.monthName(month))")
        case (nil, nil): String(localized: "search.period.any")
        }
    }

    /// Category, source, refunds only and the amount range, each with the search it leaves without it.
    var activeFilters: [ActiveSearchFilter] {
        var chips: [ActiveSearchFilter] = []
        /// Adds a chip for one active filter.
        /// - Parameters:
        ///   - id: The chip's id.
        ///   - label: The chip's text.
        ///   - clear: Removes that filter from a copy of the search.
        func add(_ id: String, _ label: String, _ clear: (inout SearchFilter) -> Void) {
            var next = filter
            clear(&next)
            chips.append(ActiveSearchFilter(id: id, label: label, cleared: next))
        }
        if let id = filter.categoryID {
            add("category", categories.first { $0.id == id }?.name ?? String(localized: "search.filter.category")) { $0.categoryID = nil }
        }
        if let id = filter.labelID {
            add("label", labels.first { $0.id == id }?.name ?? String(localized: "labels.filter")) { $0.labelID = nil }
        }
        if let id = filter.sourceID {
            add("source", sources.first { $0.id == id }?.name ?? String(localized: "search.filter.source")) { $0.sourceID = nil }
        }
        if filter.refundsOnly { add("refunds", String(localized: "search.filter.refunds")) { $0.refundsOnly = false } }
        let low = filter.minAmountCents, high = filter.maxAmountCents
        if low != nil || high != nil {
            let label = switch (low, high) {
            case let (low?, high?): "\(Money.format(low))–\(Money.format(high))"
            case let (low?, nil): String(localized: "search.amount.atLeast \(Money.format(low))")
            default: String(localized: "search.amount.upTo \(Money.format(high ?? 0))")
            }
            add("amount", label) {
                $0.minAmountCents = nil
                $0.maxAmountCents = nil
            }
        }
        return chips
    }

    /// A month's full name.
    /// - Parameter month: 1 to 12.
    /// - Returns: The name in the person's language.
    static func monthName(_ month: Int) -> String {
        Formats.current.calendar().standaloneMonthSymbols[month - 1]
    }

    /// Entries the filter matches, over every page: the type tab narrows it.
    var matchingCount: Int {
        let kinds = filter.matchableKinds
        return (kinds.contains(.expense) ? counts.expenses : 0) + (kinds.contains(.income) ? counts.income : 0)
    }

    var hasResults: Bool { !entries.isEmpty }

    // MARK: Selection

    var selectedCount: Int { selection.count }
    var hasSelection: Bool { !selection.isEmpty }

    var pageIsSelected: Bool { !entries.isEmpty && entries.allSatisfy { selection.contains($0.ref) } }

    /// After the loaded entries are all picked, offer every entry the filter matches.
    var offersSelectAllMatching: Bool {
        pageIsSelected && !selection.isAllMatching && matchingCount > entries.count && matchingCount <= SearchSelection.maxMatching
    }

    /// More than 20,000 match: the edit has to be narrowed first.
    var matchingIsTooMany: Bool { pageIsSelected && matchingCount > SearchSelection.maxMatching }

    /// Tells whether an entry is selected.
    /// - Parameter entry: The entry.
    /// - Returns: True when it is checked or all matching entries are selected.
    func isSelected(_ entry: SearchEntry) -> Bool { selection.contains(entry.ref) }

    /// Selects or unselects one entry. Doing so ends "all matching" and starts from the loaded
    /// entries. Past 1,000 of a kind it shows an error.
    /// - Parameters:
    ///   - entry: The entry.
    ///   - on: Whether to select it.
    func setSelected(_ entry: SearchEntry, _ on: Bool) {
        selection.leaveAllMatching(keeping: entries.map(\.ref))
        if on != selection.contains(entry.ref), !selection.toggle(entry.ref) { errorMessage = String(localized: "search.error.tooMany") }
    }

    /// Selects or unselects every loaded entry. Past 1,000 of a kind it shows an error.
    /// - Parameter on: Whether to select them.
    func selectPage(_ on: Bool) {
        selection.leaveAllMatching(keeping: [])
        let refs = entries.map(\.ref)
        if on == pageIsSelected { return }
        if !selection.togglePage(refs) { errorMessage = String(localized: "search.error.tooMany") }
    }

    /// Selects every entry the search matches, on every page.
    func selectAllMatching() {
        selection.selectAllMatching(filter: filter, count: matchingCount, kinds: filter.matchableKinds)
    }

    /// Selects nothing.
    func clearSelection() { selection.clear() }

    var selectionText: String { String(localized: "search.selected \(selectedCount)") }

    /// Unselects entries that are no longer in the results, once every page is loaded.
    private func dropSelectionOfMissing() {
        // An entry edited out of the filter (or deleted) is no longer on screen: keep only what is shown.
        guard !selection.isAllMatching else { return }
        let shown = Set(entries.map(\.ref))
        for ref in selection.refs where !shown.contains(ref) && nextCursor == nil { selection.toggle(ref) }
    }

    // MARK: Edit sheet

    /// Opens the month view's editor for one entry. Saving there is not in the edit history. A
    /// merchant's entry opens the bulk edit sheet instead, so the edit can be undone.
    /// - Parameter entry: The entry.
    func edit(entry: SearchEntry) {
        if merchantID != nil {
            var one = SearchSelection.empty
            one.toggle(entry.ref)
            openEdit(for: one)
            return
        }
        let onSaved: @MainActor () async -> Void = { [weak self] in await self?.entrySaved() }
        switch entry.kind {
        case .expense:
            expenseEditor = ExpenseEditorViewModel(expense: entry.expense, categories: categories, api: api, onSaved: onSaved)
        case .income:
            incomeEditor = IncomeEditorViewModel(entry: entry.incomeEntry, sources: sources, api: api, onSaved: onSaved)
        }
    }

    /// One entry was saved in its editor: reloads the other screens and the results.
    private func entrySaved() async {
        onEntriesChanged()
        await runSearch(keepingLoaded: entries.count)
    }

    /// Closes the expense or income editor without saving.
    func closeEditors() {
        expenseEditor = nil
        incomeEditor = nil
    }

    /// Opens the bulk edit sheet for the selection.
    func editSelected() {
        guard hasSelection else { return }
        openEdit(for: selection)
    }

    /// Opens the bulk edit sheet with its target fixed. It works out whether the entries may span
    /// months, assuming they do when some aren't loaded.
    /// - Parameter selection: The entries to edit.
    private func openEdit(for selection: SearchSelection) {
        let chosen = selection.isAllMatching ? entries : entries.filter { selection.contains($0.ref) }
        draftTarget = selection.target
        let scope: BulkEditDraft.Scope = selection.isMixed ? .mixed : (selection.kinds.first == .income ? .income : .expenses)
        let months = Set(chosen.map { CalendarDate.month(of: $0.date) })
        let spans = selection.isAllMatching
            ? selection.count > 1 && (filter.year == nil || filter.month == nil)
            : months.count > 1 || chosen.count < selection.count
        draft = BulkEditDraft(scope: scope, entryCount: selection.count, maySpanMonths: spans)
        similarMerchants = []
        resetPreview()
    }

    /// Closes the bulk edit sheet and drops its preview.
    func cancelEdit() {
        previewGeneration += 1
        draft = nil
        draftTarget = nil
        similarMerchants = []
        resetPreview()
    }

    /// Clears the preview; one still loading is ignored.
    private func resetPreview() {
        previewGeneration += 1
        preview = nil
        previewError = nil
        isPreviewing = false
    }

    /// Whether a typed merchant name is not stored yet ("creates a new merchant").
    /// - Parameter name: The name as typed.
    /// - Returns: True when it isn't empty and no stored merchant has it, ignoring case.
    func createsMerchant(_ name: String) -> Bool {
        let trimmed = name.trimmingCharacters(in: .whitespaces).lowercased()
        return !trimmed.isEmpty && !storedMerchants.contains { $0.lowercased() == trimmed }
    }

    /// Asks for near matches (a typo, other punctuation) of a name that would be created.
    /// - Parameter name: The name as typed; the answer is dropped if the sheet's name has changed
    ///   since.
    func loadSimilarMerchants(for name: String) async {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard createsMerchant(trimmed) else {
            similarMerchants = []
            return
        }
        let similar = (try? await api.similarMerchants(name: trimmed)) ?? []
        guard draft?.merchant.trimmingCharacters(in: .whitespaces) == trimmed else { return }
        similarMerchants = similar
    }

    /// Near matches first, then stored merchants that contain the typed text, prefix matches first.
    /// - Parameter text: The text as typed; empty suggests the first stored merchants.
    /// - Returns: At most eight names.
    func merchantSuggestions(for text: String) -> [String] {
        let needle = text.trimmingCharacters(in: .whitespaces).lowercased()
        guard !needle.isEmpty else { return Array(storedMerchants.prefix(8)) }
        let starts = storedMerchants.filter { $0.lowercased().hasPrefix(needle) }
        let contains = storedMerchants.filter { $0.lowercased().contains(needle) && !$0.lowercased().hasPrefix(needle) }
        let near = createsMerchant(text) ? similarMerchants : []
        return Array((near + (starts + contains).filter { !near.contains($0) }).prefix(8))
    }

    /// The date sentence under the Date toggle.
    var datePreview: String? {
        guard let draft else { return nil }
        switch draft.dateMode {
        case .unchanged: return nil
        case .exact:
            guard CalendarDate.isValid(draft.exactDate) else { return nil }
            return String(localized: "search.edit.preview.exact \(draft.entryCount) \(CalendarDate.shortDate(draft.exactDate))")
        case .dayOfMonth:
            guard draft.day > 0 else { return nil }
            return String(localized: "search.edit.preview.day \(draft.entryCount) \(draft.day)")
        }
    }

    /// Dry run of the sheet's changes (nothing is written). The view calls it when the changes settle.
    func refreshPreview() async {
        guard let draft, let target = draftTarget, draft.canApply else {
            resetPreview()
            return
        }
        previewGeneration += 1
        let generation = previewGeneration
        isPreviewing = true
        previewError = nil
        do {
            let result = try await api.applyBulkEdit(target: target, changes: draft.changes, dryRun: true)
            guard generation == previewGeneration else { return }
            preview = result
        } catch {
            guard generation == previewGeneration else { return }
            preview = nil
            previewError = (error as? APIError)?.message ?? String(localized: "search.error.preview")
        }
        if generation == previewGeneration { isPreviewing = false }
    }

    /// The first changed entries of the preview, as "Mar 4 · Corner Market · Food · $12.00" before and after.
    var previewLines: [BulkEditPreviewLine] {
        (preview?.items ?? []).map { item in
            BulkEditPreviewLine(id: item.id, before: describe(item.before), after: describe(item.after))
        }
    }

    /// One entry's values as a line of text.
    /// - Parameter values: The entry before or after the edit.
    /// - Returns: The parts it has, joined with " · ".
    private func describe(_ values: BulkEditValues) -> String {
        let category = categories.first { $0.id == values.categoryID }?.name
        let source = sources.first { $0.id == values.incomeSourceID }?.name
        let amount = values.amountCents.map { Money.format($0) }
        let gross = values.grossCents.map { String(localized: "search.preview.gross \(Money.format($0))") }
        let taxable = values.grossTaxableCents.map { String(localized: "search.preview.taxable \(Money.format($0))") }
        let net = values.netCents.map { String(localized: "search.preview.net \(Money.format($0))") }
        let note = values.note.isEmpty ? nil : values.note
        let marked = labels.filter { values.labelIDs.contains($0.id) }.map(\.name)
        return ([CalendarDate.shortDate(values.date), values.merchant, source, category, amount, gross, taxable, net, note]
            + marked)
            .compactMap { $0 }.joined(separator: " · ")
    }

    /// What the Category column shows.
    /// - Parameter entry: The entry.
    /// - Returns: The category's name, or the source's for income; empty when unknown.
    func categoryName(for entry: SearchEntry) -> String {
        if entry.kind == .income { return entry.incomeSourceName ?? "" }
        return categories.first { $0.id == entry.categoryID }?.name ?? ""
    }

    /// Years offered by the year filter: this year and the ones before it with entries are unknown to the
    /// API, so offer the current year and the ten before.
    /// - Parameter today: Today as `YYYY-MM-DD`.
    /// - Returns: Eleven years, newest first.
    func years(today: String = CalendarDate.today()) -> [Int] {
        let current = Int(today.prefix(4)) ?? 2026
        return Array((current - 10...current).reversed())
    }

    /// Apply is blocked until a preview of the current changes came back without problems.
    var canApplyEdit: Bool {
        guard let draft, draft.canApply, !isWorking, !isPreviewing, let preview else { return false }
        return preview.problems.isEmpty && preview.matched > 0
    }

    /// Makes the previewed edit. Success closes the sheet, clears the selection and offers Undo; a
    /// failure keeps the sheet and refreshes its preview.
    func applyEdit() async {
        guard canApplyEdit, let draft, let target = draftTarget, !isWorking else { return }
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            let result = try await api.applyBulkEdit(target: target, changes: draft.changes, dryRun: false)
            if let updated = result.history { history = updated }
            cancelEdit()
            selection.clear()
            lastApplied = result.batch
            resultMessage = result.batch == nil
                ? String(localized: "search.result.nothingChanged")
                : String(localized: "search.result.updated \(result.changed)")
            if result.batch != nil { onEntriesChanged() }
            await runSearch(keepingLoaded: entries.count)
        } catch {
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.apply")
            await refreshPreview()
        }
    }

    // MARK: Delete

    /// Dry run of deleting the selection; the answer is the confirmation.
    func requestDelete() async {
        guard hasSelection, !isWorking else { return }
        let target = selection.target
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            let result = try await api.deleteEntries(target: target, dryRun: true)
            // The selection moved on while waiting: that answer is about something else.
            guard target == selection.target else { return }
            if result.matched > 0, let summary = result.deletion {
                pendingDeletion = PendingDeletion(target: target, summary: summary)
            } else {
                resultMessage = String(localized: "search.result.nothingChanged")
                await runSearch(keepingLoaded: entries.count)
            }
        } catch {
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.delete")
        }
    }

    /// Takes the confirmed value: the dialog may clear `pendingDeletion` before its button's action runs.
    /// - Parameter pending: What the dialog showed.
    func confirmDelete(_ pending: PendingDeletion) async {
        guard !isWorking else { return }
        pendingDeletion = nil
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            let result = try await api.deleteEntries(target: pending.target, dryRun: false)
            if let updated = result.history { history = updated }
            selection.clear()
            lastApplied = result.batch
            resultMessage = result.batch == nil
                ? String(localized: "search.result.nothingChanged")
                : String(localized: "search.result.deleted \(result.changed)")
            if result.batch != nil { onEntriesChanged() }
            await runSearch(keepingLoaded: entries.count)
        } catch {
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.delete")
        }
    }

    /// Closes the delete confirmation without deleting.
    func cancelDelete() { pendingDeletion = nil }

    // MARK: History

    var canUndo: Bool { history.canUndo && history.undoable != nil && !isWorking }
    var canRedo: Bool { history.redoable != nil && !isWorking }

    /// Takes back the newest edit or delete that isn't undone.
    func undo() async {
        guard canUndo, let batch = history.undoable else { return }
        await step { try await self.api.undoBulkEdit(id: batch.id) }
    }

    /// Repeats the edit or delete undone last.
    func redo() async {
        guard canRedo, let batch = history.redoable else { return }
        await step(deletes: batch.isDelete) { try await self.api.redoBulkEdit(id: batch.id) }
    }

    /// Undo from the banner: only while that edit is still the newest one not undone.
    func undoLastApplied() async {
        guard let batch = lastApplied, history.undoable?.id == batch.id else { lastApplied = nil; return }
        await undo()
    }

    /// Drops the banner's Undo. The edit stays in the history.
    func dismissApplied() { lastApplied = nil }

    /// Runs an undo or redo, then clears the selection and reloads the results and the other
    /// screens. A failure reloads the history.
    /// - Parameters:
    ///   - deletes: True when redoing a delete, which removes the entries again rather than
    ///     restoring them.
    ///   - call: The request.
    private func step(deletes: Bool = false, _ call: @escaping () async throws -> BulkEditUndoResult) async {
        isWorking = true
        errorMessage = nil
        defer { isWorking = false }
        do {
            let result = try await call()
            history = result.history
            lastApplied = nil
            resultMessage = if result.skipped > 0 {
                deletes
                    ? String(localized: "search.result.deletedSkipped \(result.restored) \(result.skipped)")
                    : String(localized: "search.result.restoredSkipped \(result.restored) \(result.skipped)")
            } else if deletes {
                String(localized: "search.result.deleted \(result.restored)")
            } else {
                String(localized: "search.result.restored \(result.restored)")
            }
            selection.clear()
            onEntriesChanged()
            await runSearch(keepingLoaded: entries.count)
        } catch {
            errorMessage = (error as? APIError)?.message ?? String(localized: "search.error.apply")
            await loadHistory()
        }
    }

    /// Closes the error banner.
    func dismissError() { errorMessage = nil }
    /// Clears the last action's result.
    func dismissResult() { resultMessage = nil }
}
