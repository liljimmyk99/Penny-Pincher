import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Import review view model")
struct ImportReviewViewModelTests {
    /// A review over made-up rows. Nothing is loaded yet.
    /// - Parameters:
    ///   - rows: The file's checked rows.
    ///   - merchants: The stored merchants' names.
    ///   - api: The API to fill.
    /// - Returns: The view model and its API.
    private func make(rows: [ImportReviewRow] = ImportFixtures.rows(), merchants: [String] = ["Shop 0"],
                      api: FakeLedgerAPI = FakeLedgerAPI()) -> (ImportReviewViewModel, FakeLedgerAPI) {
        api.with {
            $0.importRows = rows
            $0.merchantSummaries = merchants.enumerated().map { MerchantSummary(id: "m\($0.offset)", name: $0.element, entryCount: 1) }
        }
        return (ImportReviewViewModel(api: api, importID: "i1"), api)
    }

    @Test("Loads the first page, the pickers and the stored merchants")
    func load() async {
        let (viewModel, api) = make()
        await viewModel.load()
        #expect(viewModel.rows.count == 8 && viewModel.total == 8)
        #expect(api.with { $0.rowPageSizes.first } == ImportReviewViewModel.pageSize)
        #expect(viewModel.storedMerchants == ["Shop 0"])
    }

    @Test("Selecting a page offers all matching rows, which makes a filter target")
    func selection() async {
        let (viewModel, _) = make(rows: ImportFixtures.rows(expenses: 150, income: 0))
        await viewModel.load()
        #expect(viewModel.total == 150 && viewModel.rows.count == 100)
        viewModel.selectPage(true)
        #expect(viewModel.selectedCount == 100 && viewModel.offersSelectAllMatching)
        viewModel.selectAllMatching()
        #expect(viewModel.selectedCount == 150 && !viewModel.offersSelectAllMatching)
        viewModel.setSelected(viewModel.rows[0], false)
        #expect(!viewModel.selectsAllMatching && viewModel.selectedCount == 99)
    }

    @Test("A new filter clears the selection and returns to page one")
    func filterClearsSelection() async {
        let (viewModel, _) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        var filter = viewModel.filter
        filter.sheet = .income
        await viewModel.setFilter(filter)
        #expect(viewModel.selectedCount == 0 && viewModel.page == 1)
        #expect(viewModel.rows.map(\.sheet) == [.income, .income])
        await viewModel.setSearch("nothing here")
        #expect(viewModel.rows.isEmpty)
    }

    @Test("Skip with an all-matching selection sends the filter, updates counts and announces the result")
    func skipMatching() async {
        let (viewModel, api) = make()
        var counts: [ImportSummary] = []
        viewModel.onSummary = { counts.append($0) }
        await viewModel.load()
        var filter = ImportRowFilter()
        filter.status = .problem
        await viewModel.setFilter(filter)
        viewModel.selectPage(true)
        viewModel.selectAllMatching()
        await viewModel.skip()
        #expect(api.with { $0.rowRequests } == ["skip"])
        #expect(counts.last?.rowsSkipped == 1 && counts.last?.rowsReady == 7)
        #expect(viewModel.resultMessage?.contains("1") == true)
        #expect(viewModel.canUndo)
    }

    @Test("Editing one row prefills it and sends only what differs")
    func singleRowEdit() async {
        let (viewModel, api) = make()
        await viewModel.load()
        let row = viewModel.rows[0]
        viewModel.edit(row: row)
        #expect(viewModel.draft?.merchant == row.merchant && viewModel.draft?.canApply == false)
        viewModel.draft?.merchant = "Corner Shop"
        #expect(viewModel.createsMerchant("Corner Shop") && !viewModel.createsMerchant("shop 0"))
        await viewModel.applyEdit()
        let sent = api.with { $0.editRequests }
        #expect(sent.count == 1 && sent[0].changes == ImportRowChanges(merchant: "Corner Shop"))
        #expect(viewModel.draft == nil)
    }

    @Test("Both date modes build the right change and preview")
    func dateModes() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        #expect(viewModel.draft?.showsMultiMonthWarning == false)
        viewModel.draft?.dateMode = .exact
        viewModel.draft?.exactDate = "2023-05-09"
        #expect(viewModel.draft?.showsMultiMonthWarning == true)
        #expect(viewModel.datePreview != nil && viewModel.draft?.changes.date == .exact("2023-05-09"))
        viewModel.draft?.dateMode = .dayOfMonth
        viewModel.draft?.day = 31
        #expect(viewModel.draft?.changes.date == .dayOfMonth(31))
        #expect(viewModel.datePreview?.contains("31") == true)
        await viewModel.applyEdit()
        // A mixed selection is one request per sheet.
        #expect(api.with { $0.editRequests.count } == 2)
        #expect(api.with { $0.editRequests.map(\.changes) }.allSatisfy { $0.date == .dayOfMonth(31) })
    }

    @Test("A mixed selection only allows Date and Note")
    func mixed() async {
        let (viewModel, _) = make()
        await viewModel.load()
        viewModel.selectPage(true)
        viewModel.editSelected()
        #expect(viewModel.draft?.scope == .mixed && viewModel.draft?.allowsRowFields == false)
        viewModel.draft?.merchant = "Ignored"
        #expect(viewModel.draft?.canApply == false)
        viewModel.draft?.note = "hello"
        #expect(viewModel.draft?.changes == ImportRowChanges(note: "hello"))
    }

    @Test("Clearing the note sends an empty string; bad amounts block Apply")
    func noteAndAmounts() {
        var draft = ImportEditDraft(scope: .expenses, rowCount: 2)
        draft.clearNote = true
        #expect(draft.changes.note == "")
        draft.amount = "abc"
        #expect(!draft.canApply && draft.invalidFields == ["amount"])
        draft.amount = "-5.00"
        #expect(draft.canApply && draft.changes.amountCents == -500)
    }

    @Test("Merchant suggestions list stored merchants first")
    func suggestions() async {
        let (viewModel, _) = make(merchants: ["Corner Market", "Market Corner", "Bakery"])
        await viewModel.load()
        #expect(viewModel.merchantSuggestions(for: "corner") == ["Corner Market", "Market Corner"])
        #expect(viewModel.merchantSuggestions(for: "").count == 3)
    }

    @Test("Merchants to check group spellings and the closest stored name applies to all their rows")
    func merchantsToCheck() async {
        let similar = ImportMerchantMatch(kind: .similar, similar: ["Shop 1"])
        let (viewModel, api) = make(rows: ImportFixtures.rows(expenses: 4, income: 0, merchantMatch: similar), merchants: ["Shop 1"])
        await viewModel.load()
        #expect(viewModel.merchantsToCheck.count == 2)
        let item = viewModel.merchantsToCheck[0]
        #expect(item.count == 2 && item.suggestion == "Shop 1")
        await viewModel.useMerchant("Shop 1", for: item)
        #expect(api.with { $0.editRequests[0].changes } == ImportRowChanges(merchant: "Shop 1"))
    }

    @Test("Map to… selects the rows with that problem and opens the sheet on the category")
    func mapProblem() async {
        let (viewModel, api) = make(rows: ImportFixtures.rows(expenses: 8, income: 0))
        await viewModel.load()
        await viewModel.mapProblem(code: "unknown_category")
        #expect(viewModel.selectedCount == 2)
        #expect(viewModel.draft?.focus == .category && viewModel.draft?.scope == .expenses)
        viewModel.draft?.category = "Food"
        await viewModel.applyEdit()
        #expect(api.with { $0.editRequests[0].changes } == ImportRowChanges(category: "Food"))
        #expect(api.with { $0.importRows.filter { $0.category == "Pets" } }.isEmpty)
    }

    @Test("Undo and redo step through the history and refresh the counts")
    func undoRedo() async {
        let (viewModel, _) = make()
        var counts: [ImportSummary] = []
        viewModel.onSummary = { counts.append($0) }
        await viewModel.load()
        #expect(!viewModel.canUndo)
        viewModel.setSelected(viewModel.rows[0], true)
        await viewModel.skip()
        #expect(viewModel.canUndo && !viewModel.canRedo && counts.last?.rowsSkipped == 1)
        await viewModel.undo()
        #expect(counts.last?.rowsSkipped == 0 && viewModel.canRedo && !viewModel.canUndo)
        await viewModel.redo()
        #expect(counts.last?.rowsSkipped == 1 && !viewModel.canRedo)
    }

    @Test("A 409 asks the import model to follow the server; a network error keeps the selection")
    func errors() async {
        let (viewModel, api) = make()
        var followed = 0
        viewModel.onWrongStatus = { followed += 1 }
        await viewModel.load()
        viewModel.selectPage(true)
        api.with { $0.failures["skipImportRows"] = APIError(code: "import_wrong_status", status: 409, message: "Not in review") }
        await viewModel.skip()
        #expect(followed == 1 && viewModel.errorMessage == "Not in review" && viewModel.selectedCount == 8)
        api.with { $0.failures["skipImportRows"] = .network() }
        await viewModel.skip()
        #expect(followed == 1 && viewModel.errorMessage != nil && viewModel.selectedCount == 8)
    }
}
