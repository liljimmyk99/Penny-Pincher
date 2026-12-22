import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Custom trends view model")
struct CustomTrendsViewModelTests {
    static let storeTrend = SavedTrend(id: "t1", name: "Store runs", matchType: .merchant, merchantID: Fixture.store.id,
                                       categoryID: nil, matchText: nil, measure: .amount, sortOrder: 0)
    static let noteTrend = SavedTrend(id: "t2", name: "Weekly", matchType: .note, merchantID: nil, categoryID: nil,
                                      matchText: "weekly", measure: .count, sortOrder: 1)

    /// A view model in March 2026 whose API has two saved trends, two months of figures and three
    /// February entries. Nothing is loaded yet.
    /// - Parameter change: Changes the API's data further.
    /// - Returns: The view model and its API.
    private func make(_ change: (inout FakeLedgerAPI.State) -> Void = { _ in }) -> (CustomTrendsViewModel, FakeLedgerAPI) {
        let api = Fixture.ledger { state in
            state.merchants = [Fixture.store, Fixture.cafe]
            state.savedTrends = [Self.storeTrend, Self.noteTrend]
            state.trendBuckets[Fixture.store.id] = [TrendBucket(period: "2026-02", totalCents: 5_000, count: 2),
                                                    TrendBucket(period: "2026-03", totalCents: 3_000, count: 1)]
            state.expenses = [
                Fixture.expense("e1", "2026-02-03", 2_500, merchant: Fixture.store),
                Fixture.expense("e2", "2026-02-10", 1_000, merchant: Fixture.cafe),
                Fixture.expense("e3", "2026-02-20", -500, merchant: Fixture.store, note: "Returned"),
            ]
            change(&state)
        }
        return (CustomTrendsViewModel(api: api, today: { "2026-03-15" }), api)
    }

    @Test("It loads the saved trends, names and each trend's last twelve months")
    func load() async {
        let (viewModel, api) = make()
        await viewModel.load()
        #expect(api.calls == ["savedTrends", "categories", "allMerchants", "customTrend:m-store", "customTrend:weekly"])
        #expect(api.with { $0.trendQueries.first }
            == CustomTrendQuery(merchantID: "m-store", from: "2025-04-01", to: "2026-03-31"))
        #expect(viewModel.selectedID == "t1" && viewModel.measure == .amount)
        #expect(viewModel.rows.map(\.detail) == ["Merchant: Corner Store · Amount", "Note contains “weekly” · Count"])
        #expect(viewModel.rows[0].values.count == 12)
        #expect(viewModel.rows[0].values.suffix(2) == [5_000, 3_000])
        #expect(viewModel.pills == ["Merchant: Corner Store", "Last 12 months", "Tracking since February 2026"])
    }

    @Test("Tiles: year to date, monthly average with its change, peak month, average per visit")
    func tiles() async throws {
        let (viewModel, _) = make()
        await viewModel.load()
        let tiles = viewModel.tiles
        #expect(tiles.map(\.valueText) == ["$80.00", "$40.00", "$50.00", "$26.67"])
        #expect(tiles[0].caption == "2026")
        let change = try #require(tiles[1].change)
        #expect(change.tone == .better && change.text == "▼ −$20.00")
        #expect(tiles[2].caption == "February 2026")
        #expect(tiles[3].caption == "Last 12 months")

        viewModel.measure = .count
        #expect(viewModel.tiles.map(\.valueText) == ["3", "2", "2", "$26.67"])
        #expect(viewModel.chartTitle == "Per month · Count")
        #expect(viewModel.bars.last?.value == 1 && viewModel.bars.last?.label == "Mar")
    }

    @Test("Selecting a bar lists that month's matching entries; selecting it again clears them")
    func monthEntries() async {
        let (viewModel, _) = make()
        await viewModel.load()
        await viewModel.selectMonth("2026-02")
        #expect(viewModel.selectedMonth == "2026-02")
        #expect(viewModel.entriesTitle == "February 2026 entries")
        #expect(viewModel.entryRows.map(\.id) == ["e3", "e1"])
        #expect(viewModel.entryRows[0].isRefund)
        #expect(viewModel.entryRows[0].detail == "Food · Returned · Refund")
        #expect(viewModel.entryRows[0].amountText == "−$5.00")
        #expect(viewModel.transactionsLink == TransactionsLink(month: "2026-02", search: "Corner Store"))

        var opened: [TransactionsLink] = []
        viewModel.openTransactions = { opened.append($0) }
        viewModel.openInTransactions()
        #expect(opened == [TransactionsLink(month: "2026-02", search: "Corner Store")])

        await viewModel.selectMonth("2026-02")
        #expect(viewModel.selectedMonth == nil && viewModel.entries.isEmpty)

        await viewModel.selectMonth("2026-01")
        #expect(viewModel.entriesEmptyText == "No matching entries in January.")
    }

    @Test("Each trend is fetched over its own range; all time is trimmed to the first match")
    func ranges() async {
        let short = SavedTrend(id: "t3", name: "Short", matchType: .note, matchText: "short", range: .last3,
                               measure: .amount, sortOrder: 2)
        let since = SavedTrend(id: "t4", name: "Since", matchType: .note, matchText: "since", range: .since,
                               sinceDate: "2025-12-10", measure: .amount, sortOrder: 3)
        let all = SavedTrend(id: "t5", name: "All", matchType: .note, matchText: "all", range: .all,
                             measure: .amount, sortOrder: 4)
        let (viewModel, api) = make { state in
            state.savedTrends = [short, since, all]
            state.trendBuckets["all"] = [TrendBucket(period: "2024-11", totalCents: 1_000, count: 1)]
        }
        await viewModel.load()
        let queries = api.with { $0.trendQueries }
        #expect(queries.map(\.from) == ["2026-01-01", "2025-12-10", "1926-04-01"])
        #expect(queries.allSatisfy { $0.to == "2026-03-31" })
        #expect(viewModel.rows.map(\.values.count) == [3, 4, 17])

        viewModel.selectedID = "t4"
        #expect(viewModel.pills.contains("Since 12/10/2025"))
        viewModel.selectedID = "t5"
        #expect(viewModel.pills.contains("All time"))
        #expect(viewModel.tiles.last?.caption == "Last 17 months")
    }

    @Test("A range starting after January is fetched from January: year to date counts it all, the rest only the range")
    func yearToDate() async throws {
        let short = SavedTrend(id: "t3", name: "Short", matchType: .merchant, merchantID: Fixture.store.id,
                               splitByCategory: true, range: .last3, measure: .amount, sortOrder: 0)
        let api = Fixture.ledger { state in
            state.merchants = [Fixture.store]
            state.savedTrends = [short]
            state.trendBuckets[Fixture.store.id] = [TrendBucket(period: "2026-01", totalCents: 1_000, count: 1),
                                                    TrendBucket(period: "2026-04", totalCents: 2_000, count: 1),
                                                    TrendBucket(period: "2026-06", totalCents: 3_000, count: 2)]
            state.trendSeries[Fixture.store.id] = [
                CustomTrend.Series(categoryID: Fixture.food.id, totalCents: 6_000, count: 4,
                                   buckets: [TrendBucket(period: "2026-01", totalCents: 1_000, count: 1),
                                             TrendBucket(period: "2026-04", totalCents: 2_000, count: 1),
                                             TrendBucket(period: "2026-06", totalCents: 3_000, count: 2)]),
            ]
        }
        let viewModel = CustomTrendsViewModel(api: api, today: { "2026-07-15" })
        await viewModel.load()
        #expect(api.with { $0.trendQueries.map(\.from) } == ["2026-01-01"])
        #expect(viewModel.bars.map(\.id) == ["2026-05", "2026-06", "2026-07"])
        #expect(viewModel.rows[0].values == [0, 3_000, 0])
        #expect(viewModel.tiles.first?.valueText == "$60.00")
        #expect(viewModel.tiles.last?.caption == "Last 3 months")
        #expect(viewModel.pills.contains("Tracking since June 2026"))
        #expect(viewModel.categoryRows.map(\.totalText) == ["$30.00"])
        #expect(viewModel.categoryRows[0].values == [0, 3_000, 0])
        #expect(viewModel.categoryBars.map(\.amountText) == ["$30.00"])
        viewModel.measure = .count
        #expect(viewModel.tiles.first?.valueText == "4")

        // A since date mid-month is fetched on its own for the chart.
        let since = SavedTrend(id: "t4", name: "Since", matchType: .merchant, merchantID: Fixture.store.id,
                               range: .since, sinceDate: "2026-05-10", measure: .amount, sortOrder: 1)
        api.with { $0.savedTrends = [since]; $0.trendQueries = [] }
        await viewModel.load()
        #expect(api.with { $0.trendQueries.map(\.from) } == ["2026-01-01", "2026-05-10"])
        viewModel.selectedID = "t4"
        #expect(viewModel.bars.map(\.id) == ["2026-05", "2026-06", "2026-07"])
        #expect(viewModel.tiles.first?.valueText == "$60.00")
    }

    @Test("A narrowed trend says its category, sends it, and keeps it in the Transactions link")
    func narrowed() async {
        let narrowed = SavedTrend(id: "t3", name: "Store food", matchType: .merchant, merchantID: Fixture.store.id,
                                  categoryID: Fixture.food.id, range: .last6, measure: .amount, sortOrder: 0)
        let (viewModel, api) = make { state in
            state.savedTrends = [narrowed]
            state.trendLastDates[Fixture.store.id] = "2026-03-14"
        }
        await viewModel.load()
        #expect(api.with { $0.trendQueries }
            == [CustomTrendQuery(categoryID: "c-food", merchantID: "m-store", from: "2025-10-01", to: "2026-03-31")])
        #expect(viewModel.rows[0].detail == "Merchant: Corner Store · Food · Amount")
        #expect(viewModel.pills == ["Merchant: Corner Store · Food", "Last 6 months", "Tracking since February 2026",
                                    "Last purchase yesterday"])
        #expect(!viewModel.isSplit && viewModel.categoryBars.isEmpty)

        await viewModel.selectMonth("2026-02")
        #expect(viewModel.entryRows.map(\.id) == ["e3", "e1"])
        #expect(viewModel.transactionsLink == TransactionsLink(month: "2026-02", categoryID: "c-food", search: "Corner Store"))
    }

    @Test("A split trend asks for each category and ranks them in the chosen measure")
    func split() async throws {
        let split = SavedTrend(id: "t3", name: "Store split", matchType: .merchant, merchantID: Fixture.store.id,
                               splitByCategory: true, measure: .amount, sortOrder: 0)
        let (viewModel, api) = make { state in
            state.savedTrends = [split]
            state.trendSeries[Fixture.store.id] = [
                CustomTrend.Series(categoryID: Fixture.food.id, totalCents: 6_000, count: 1,
                                   buckets: [TrendBucket(period: "2026-02", totalCents: 6_000, count: 1)]),
                CustomTrend.Series(categoryID: Fixture.saving.id, totalCents: 2_500, count: 2,
                                   buckets: [TrendBucket(period: "2026-03", totalCents: 2_500, count: 2)]),
                CustomTrend.Series(categoryID: Fixture.fun.id, totalCents: -500, count: 0,
                                   buckets: [TrendBucket(period: "2026-03", totalCents: -500, count: 0)]),
            ]
        }
        await viewModel.load()
        #expect(api.with { $0.trendQueries.first?.splitByCategory } == true)
        #expect(viewModel.isSplit)
        #expect(viewModel.pills.contains("Split by category"))
        #expect(viewModel.splitTitle == "By category · Last 12 months")
        #expect(viewModel.categoryBars.map(\.name) == ["Food", "Saving"])
        #expect(viewModel.categoryBars.map(\.amountText) == ["$60.00", "$25.00"])
        #expect(viewModel.categoryBars[1].isSaving)
        #expect(viewModel.categoryRows.map(\.name) == ["Food", "Saving", "Fun"])
        #expect(viewModel.categoryRows[2].totalText == "−$5.00")
        #expect(viewModel.categoryRows[0].values.count == 12)

        viewModel.measure = .count
        #expect(viewModel.categoryBars.map(\.name) == ["Saving", "Food"])
        #expect(viewModel.categoryRows.map(\.totalText) == ["2", "1", "0"])

        viewModel.highlightCategory(Fixture.food.id)
        #expect(viewModel.highlightedCategoryID == Fixture.food.id)
        viewModel.highlightCategory(Fixture.food.id)
        #expect(viewModel.highlightedCategoryID == nil)
    }

    @Test("Choosing another trend uses its own measure and clears the month")
    func switching() async {
        let (viewModel, _) = make()
        await viewModel.load()
        viewModel.measure = .count
        await viewModel.selectMonth("2026-02")
        viewModel.selectedID = "t2"
        #expect(viewModel.measure == .count)
        #expect(viewModel.selectedMonth == nil)
        viewModel.selectedID = "t1"
        #expect(viewModel.measure == .amount)
    }

    @Test("A failed first load shows the error; a trend whose months fail can be retried")
    func failures() async {
        let (failing, failingAPI) = make()
        failingAPI.with { $0.failures["savedTrends"] = APIError.network() }
        await failing.load()
        #expect(failing.phase.errorMessage != nil)

        let (viewModel, api) = make()
        api.with { $0.failures["customTrend:m-store"] = APIError.network() }
        await viewModel.load()
        #expect(viewModel.phase == .loaded)
        #expect(viewModel.detailPhase.errorMessage != nil)
        #expect(viewModel.tiles.isEmpty)
        api.with { $0.failures = [:] }
        await viewModel.retrySelected()
        #expect(viewModel.detailPhase == .loaded)
        #expect(!viewModel.tiles.isEmpty)
    }

    @Test("No saved trends shows the empty state")
    func empty() async {
        let (viewModel, _) = make { $0.savedTrends = [] }
        await viewModel.load()
        #expect(viewModel.isEmpty)
        #expect(viewModel.selectedID == nil)
    }

    @Test("A new trend is saved, added to the list, selected and charted")
    func newTrend() async throws {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.startNewTrend()
        let editor = try #require(viewModel.newTrend)
        editor.name = "Store again"
        editor.merchant = "corner store"
        #expect(await editor.save())
        #expect(api.with { $0.trendDrafts.last }
            == SavedTrendDraft(name: "Store again", matchType: .merchant, merchantID: "m-store", measure: .amount))
        #expect(viewModel.trends.count == 3)
        #expect(viewModel.selectedID == "trend-Store again")
        #expect(viewModel.selectedBuckets?.count == 12)
    }

    @Test("Editing a trend updates it in place, keeps it selected and charts it again")
    func edit() async throws {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.selectedID = "t2"
        viewModel.edit("t2")
        let editor = try #require(viewModel.newTrend)
        #expect(editor.isEditing && editor.text == "weekly")
        editor.name = "Weekly shop"
        editor.text = "shop"
        editor.measure = .amount
        #expect(await editor.save())
        #expect(api.calls.contains("updateSavedTrend:t2") && !api.calls.contains { $0.hasPrefix("createSavedTrend") })
        #expect(viewModel.trends.map(\.name) == ["Store runs", "Weekly shop"])
        #expect(viewModel.selectedID == "t2" && viewModel.measure == .amount)
        #expect(api.calls.last == "customTrend:shop")
    }

    @Test("Deleting the selected trend asks first, removes it and selects the next one")
    func delete() async {
        let (viewModel, api) = make()
        await viewModel.load()
        viewModel.requestDelete("t1")
        #expect(viewModel.confirmsDelete && viewModel.deleteTitle == "Delete “Store runs”?")
        viewModel.confirmsDelete = false  // the dialog closing, before the delete runs
        await viewModel.delete(Self.storeTrend)
        #expect(api.calls.contains("deleteSavedTrend:t1"))
        #expect(!viewModel.confirmsDelete)
        #expect(viewModel.trends.map(\.id) == ["t2"])
        #expect(viewModel.selectedID == "t2")
    }

    @Test("A failed delete keeps the trend and shows why")
    func deleteFails() async {
        let (viewModel, api) = make()
        await viewModel.load()
        api.with { $0.failures["deleteSavedTrend:t1"] = APIError.network() }
        await viewModel.delete(Self.storeTrend)
        #expect(viewModel.trends.count == 2 && viewModel.selectedID == "t1")
        #expect(viewModel.showsActionError)
    }
}
