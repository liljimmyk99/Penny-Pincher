import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Search view model")
struct SearchViewModelTests {
    /// A search over made-up entries, two categories and one source. Nothing is loaded yet.
    /// - Parameters:
    ///   - entries: The stored entries.
    ///   - api: The API to fill.
    /// - Returns: The view model and its API.
    private func make(entries: [SearchEntry] = SearchFixtures.entries(expenses: 3, income: 1),
                      api: FakeLedgerAPI = FakeLedgerAPI()) -> (SearchViewModel, FakeLedgerAPI) {
        api.with {
            $0.searchEntries = entries
            $0.categories = [ExpenseCategory(id: "c1", name: "Food", color: nil, isSaving: false, isProtected: false, sortOrder: 0),
                             ExpenseCategory(id: "c2", name: "Other", color: nil, isSaving: false, isProtected: true, sortOrder: 1)]
            $0.sources = [IncomeSource(id: "s1", name: "Job", isProtected: false, hasEntries: true, sortOrder: 0)]
        }
        return (SearchViewModel(api: api), api)
    }

    @Test("Loads the first page, the pickers and the history")
    func load() async {
        let (viewModel, api) = make()
        await viewModel.load()
        #expect(viewModel.entries.count == 4 && viewModel.counts.total == 4)
        #expect(viewModel.categories.count == 2 && viewModel.sources.count == 1)
        #expect(api.calls.contains("listBulkEdits"))
    }

    @Test("Pages by cursor without repeating entries")
    func paging() async {
        let (viewModel, api) = make(entries: SearchFixtures.entries(expenses: 70))
        await viewModel.load()
        #expect(viewModel.entries.count == SearchViewModel.pageSize && viewModel.nextCursor != nil)
        await viewModel.loadMore()
        #expect(viewModel.entries.count == 70 && viewModel.nextCursor == nil)
        #expect(api.with { $0.searchRequests.last?.cursor } == "50")
    }

    @Test("Switching tab drops the filters that tab doesn't offer; chips remove one filter; Clear keeps text and tab")
    func tabsAndChips() async {
        let (viewModel, _) = make()
        await viewModel.load()
        var filter = SearchFilter(query: "coffee", kind: .expense, year: 2026, month: 3, categoryID: "c1", refundsOnly: true)
        filter.minAmountCents = 500
        await viewModel.setFilter(filter)
        #expect(viewModel.periodLabel.contains("2026"))
        #expect(viewModel.activeFilters.map(\.id) == ["category", "refunds", "amount"])
        #expect(viewModel.activeFilters.first?.label == "Food")
        await viewModel.setFilter(viewModel.activeFilters[0].cleared)
        #expect(viewModel.filter.categoryID == nil && viewModel.filter.refundsOnly)
        #expect(viewModel.filter.withKind(.income) == SearchFilter(query: "coffee", kind: .income, year: 2026, month: 3, minAmountCents: 500))
        await viewModel.clearFilters()
        #expect(viewModel.filter == SearchFilter(query: "coffee", kind: .expense))
        #expect(!viewModel.filter.hasFilters)
    }

    @Test("The text and filters are sent, and a new filter clears the selection")
    func filters() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.setSelected(viewModel.entries[0], true)
        #expect(viewModel.selectedCount == 1)
        var filter = viewModel.filter
        filter.kind = .expense
        filter.year = 2026
        await viewModel.setFilter(filter)
        #expect(viewModel.selectedCount == 0)
        #expect(api.with { $0.searchRequests.last?.filter } == filter)
        await viewModel.setQuery("shop")
        #expect(api.with { $0.searchRequests.last?.filter.query } == "shop")
    }

    @Test("A column sort is sent to the server, flips on a second click, and keeps the selection")
    func sorting() async {
        let (viewModel, api) = make()
        await viewModel.load()
        #expect(api.with { $0.searchSorts.last } == SearchSort(.date, order: .reverse))
        viewModel.setSelected(viewModel.entries[0], true)

        await viewModel.setSort([SearchSort(.amount)])
        #expect(api.with { $0.searchSorts.last } == SearchSort(.amount, order: .reverse))
        #expect(viewModel.selectedCount == 1)
        await viewModel.setSort([SearchSort(.amount, order: .forward)])
        #expect(viewModel.sort == SearchSort(.amount, order: .forward))
        #expect(SearchSort(.note).order == .forward)

        let requests = api.with { $0.searchSorts.count }
        await viewModel.setSort([viewModel.sort])
        #expect(api.with { $0.searchSorts.count } == requests)
    }

    @Test("Selecting the loaded entries offers all matching, which selects the count over every page")
    func selectAllMatching() async {
        let (viewModel, _) = make(entries: SearchFixtures.entries(expenses: 70))
        await viewModel.load()
        viewModel.selectPage(true)
        #expect(viewModel.selectedCount == 50 && viewModel.offersSelectAllMatching)
        viewModel.selectAllMatching()
        #expect(viewModel.selectedCount == 70 && !viewModel.offersSelectAllMatching)
        viewModel.setSelected(viewModel.entries[0], false)
        #expect(!viewModel.selection.isAllMatching && viewModel.selectedCount == 49)
    }

    @Test("A mixed selection can only change the date and note")
    func mixed() async {
        let (viewModel, _) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        #expect(viewModel.draft?.scope == .mixed)
        viewModel.draft?.categoryID = "c2"
        viewModel.draft?.note = "x"
        #expect(viewModel.draft?.changes == BulkEditChanges(note: "x"))
    }

    @Test("One row opens the month view's editor, which saves and reloads")
    func single() async {
        let (viewModel, api) = make()
        api.with { $0.expenses = [SearchFixtures.expense(0).expense] }
        await viewModel.load()
        var reloads = 0
        viewModel.onEntriesChanged = { reloads += 1 }
        viewModel.edit(entry: viewModel.entries[0])
        #expect(viewModel.draft == nil && viewModel.expenseEditor?.merchant == "Shop")
        viewModel.expenseEditor?.merchant = "Other shop"
        let saved = await viewModel.expenseEditor?.save()
        #expect(saved == true)
        #expect(api.with { $0.expenseChanges.last?.1.merchantName } == "Other shop" && reloads == 1)
        viewModel.edit(entry: viewModel.entries[3])
        #expect(viewModel.incomeEditor?.original.netCents == 3_500)
    }

    @Test("A merchant's entries load in one go, sort here, and edit through the undoable bulk edit")
    func merchantEntries() async {
        let api = FakeLedgerAPI()
        api.with {
            $0.expenses = [Fixture.expense("e1", "2026-01-09", 900, note: "b"), Fixture.expense("e2", "2026-03-04", 500),
                           Fixture.expense("e3", "2026-02-01", -200, note: "A"),
                           Fixture.expense("x", "2026-03-04", 100, merchant: Merchant(id: "other", name: "Other"))]
        }
        let viewModel = SearchViewModel(api: api, merchantID: Fixture.store.id)
        await viewModel.load()
        #expect(viewModel.entries.map(\.entryID) == ["e2", "e3", "e1"])
        #expect(viewModel.matchingCount == 3 && viewModel.nextCursor == nil && !api.calls.contains("searchEntries"))

        await viewModel.setSort([SearchSort(.date, order: .forward)])
        #expect(viewModel.entries.map(\.entryID) == ["e1", "e3", "e2"])
        await viewModel.setSort([SearchSort(.amount)])
        #expect(viewModel.entries.map(\.entryID) == ["e1", "e2", "e3"])
        await viewModel.setSort([SearchSort(.note)])
        #expect(viewModel.entries.map(\.entryID) == ["e3", "e1", "e2"])
        await viewModel.setSort([SearchSort(.note, order: .reverse)])
        #expect(viewModel.entries.map(\.entryID) == ["e1", "e3", "e2"])

        // A row's Edit is about that row only, whatever is selected.
        viewModel.selectPage(true)
        #expect(!viewModel.offersSelectAllMatching)
        viewModel.edit(entry: viewModel.entries[0])
        #expect(viewModel.expenseEditor == nil && viewModel.draft?.entryCount == 1)
        viewModel.draft?.note = "fixed"
        await viewModel.refreshPreview()
        await viewModel.applyEdit()
        #expect(api.with { $0.bulkRequests.last?.0 } == .entries([SearchRef(kind: .expense, id: "e1")]))
        #expect(viewModel.lastApplied != nil)
        await viewModel.undoLastApplied()
        #expect(api.with { $0.bulkUndone } == ["batch1"])

        viewModel.selectPage(true)
        viewModel.editSelected()
        #expect(viewModel.draft?.entryCount == 3 && viewModel.draft?.dateMode == .dayOfMonth)
    }

    @Test("Date starts as Day of month across months, and keeps dates until a day is chosen")
    func dateDefault() async {
        let (viewModel, _) = make(entries: [SearchFixtures.expense(0), SearchFixtures.expense(1, date: "2026-02-04")])
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        #expect(viewModel.draft?.dateMode == .dayOfMonth && viewModel.draft?.changes.isEmpty == true)
        viewModel.draft?.day = 5
        #expect(viewModel.draft?.changes == BulkEditChanges(date: .dayOfMonth(5)))
    }

    @Test("A refund keeps its link when edited from a row")
    func refundLink() {
        var refund = SearchFixtures.expense(1, amount: -1_800)
        refund.refundedExpenseID = "e9"
        #expect(refund.expense.refundedExpenseID == "e9" && refund.expense.amountCents == -1_800)
    }

    @Test("A misspelled merchant is offered the stored one first")
    func similar() async {
        let (viewModel, api) = make()
        api.with { $0.similarMerchants = ["Corner Market"] }
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.merchant = "Corner Markte"
        await viewModel.loadSimilarMerchants(for: "Corner Markte")
        #expect(viewModel.merchantSuggestions(for: "Corner Markte") == ["Corner Market"])
    }

    @Test("Preview is a dry run; Apply waits for it and is blocked by problems")
    func preview() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.dateMode = .exact
        viewModel.draft?.exactDate = "2026-03-15"
        #expect(!viewModel.canApplyEdit)
        await viewModel.refreshPreview()
        #expect(api.with { $0.bulkRequests.last?.dryRun } == true)
        #expect(viewModel.canApplyEdit)

        api.with {
            $0.bulkPreview = BulkEditResult(dryRun: true, matched: 4, changed: 4, unchanged: 0, createdMerchants: [], items: [],
                                            problems: [BulkEditProblem(kind: .expense, entryID: "e0", column: "date", code: "invalid_date", message: "Bad date")],
                                            batch: nil, history: nil)
        }
        await viewModel.refreshPreview()
        #expect(!viewModel.canApplyEdit)
    }

    @Test("Apply sends only the changed fields, clears the selection and offers Undo")
    func apply() async {
        let (viewModel, api) = make()
        await viewModel.load()
        var reloads = 0
        viewModel.onEntriesChanged = { reloads += 1 }
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.note = "moved"
        await viewModel.refreshPreview()
        await viewModel.applyEdit()
        let request = api.with { $0.bulkRequests.last }
        #expect(request?.dryRun == false && request?.changes == BulkEditChanges(note: "moved"))
        #expect(viewModel.selectedCount == 0 && viewModel.draft == nil)
        #expect(viewModel.lastApplied != nil && viewModel.canUndo && reloads == 1)
    }

    @Test("A typed merchant that is not stored creates a new one")
    func newMerchant() async {
        let (viewModel, api) = make()
        api.with { $0.merchantSummaries = [MerchantSummary(id: "m1", name: "Corner Market", entryCount: 3)] }
        await viewModel.load()
        #expect(!viewModel.createsMerchant("corner market"))
        #expect(viewModel.createsMerchant("Brand New"))
        #expect(viewModel.merchantSuggestions(for: "cor") == ["Corner Market"])
    }

    @Test("A failed apply keeps the sheet and the selection and says so")
    func applyFails() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.note = "x"
        await viewModel.refreshPreview()
        api.with { $0.failures["applyBulkEdit"] = APIError(code: "invalid_request", status: 400, message: "Nope") }
        await viewModel.applyEdit()
        #expect(viewModel.errorMessage == "Nope" && viewModel.draft != nil && viewModel.selectedCount == 4)
    }

    @Test("Undo takes back the newest edit, Redo puts back the one undone last")
    func undoRedo() async {
        let (viewModel, api) = make()
        await viewModel.load()
        for note in ["a", "b"] {
            viewModel.selectPage(true)
            viewModel.editSelected()
            viewModel.draft?.note = note
            await viewModel.refreshPreview()
            await viewModel.applyEdit()
        }
        #expect(viewModel.history.items.count == 2 && viewModel.canUndo && !viewModel.canRedo)
        await viewModel.undo()
        #expect(api.with { $0.bulkUndone } == ["batch2"] && viewModel.canRedo)
        await viewModel.redo()
        #expect(api.with { $0.bulkRedone } == ["batch2"] && !viewModel.canRedo)
    }

    @Test("A conflict from undo shows its message and reloads the history")
    func undoConflict() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.note = "a"
        await viewModel.refreshPreview()
        await viewModel.applyEdit()
        api.with { $0.failures["undoBulkEdit"] = APIError(code: "not_latest_batch", status: 409, message: "Not the newest edit") }
        await viewModel.undo()
        #expect(viewModel.errorMessage == "Not the newest edit")
        #expect(api.calls.filter { $0 == "listBulkEdits" }.count == 2)
    }

    @Test("Undo from the banner works only while that edit is the newest")
    func bannerUndo() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        viewModel.draft?.note = "a"
        await viewModel.refreshPreview()
        await viewModel.applyEdit()
        await viewModel.undoLastApplied()
        #expect(api.with { $0.bulkUndone } == ["batch1"] && viewModel.lastApplied == nil)
    }

    @Test("Delete confirms from a dry run, then deletes and offers Undo; redo says deleted")
    func delete() async throws {
        let (viewModel, api) = make()
        await viewModel.load()
        var reloads = 0
        viewModel.onEntriesChanged = { reloads += 1 }
        viewModel.selectPage(true)
        await viewModel.requestDelete()
        let pending = try #require(viewModel.pendingDeletion)
        #expect(api.with { $0.deleteRequests.map(\.dryRun) } == [true] && reloads == 0)
        #expect(pending.summary.count == 4 && pending.message.contains(Money.format(1_200)))
        viewModel.cancelDelete()
        await viewModel.confirmDelete(pending)
        #expect(api.with { $0.deleteRequests.last?.dryRun } == false)
        #expect(api.with { $0.deleteRequests.last?.target } == pending.target)
        #expect(viewModel.selectedCount == 0 && viewModel.lastApplied?.isDelete == true && reloads == 1)
        await viewModel.undoLastApplied()
        #expect(api.with { $0.bulkUndone } == ["batch1"])
        await viewModel.redo()
        #expect(viewModel.resultMessage == String(localized: "search.result.deleted \(1)"))
    }

    @Test("A failed delete preview shows the message and asks nothing")
    func deleteFails() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        api.with { $0.failures["previewDelete"] = APIError(code: "invalid_request", status: 400, message: "Nope") }
        await viewModel.requestDelete()
        #expect(viewModel.errorMessage == "Nope" && viewModel.pendingDeletion == nil && viewModel.selectedCount == 4)
    }
}
