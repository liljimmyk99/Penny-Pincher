import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("New trend sheet")
struct NewTrendViewModelTests {
    /// An empty form for a new trend on 15 March 2026.
    /// - Parameter change: Sets up the API's data.
    /// - Returns: The form, its API and a log of the trends it saved.
    private func make(_ change: (inout FakeLedgerAPI.State) -> Void = { _ in }) -> (NewTrendViewModel, FakeLedgerAPI, CreatedLog) {
        let api = Fixture.ledger(change)
        let created = CreatedLog()
        let viewModel = NewTrendViewModel(categories: Fixture.categories, merchants: [Fixture.cafe, Fixture.store],
                                          api: api, today: "2026-03-15", onSaved: { created.trends.append($0) })
        return (viewModel, api, created)
    }

    @Test("A name and a merchant are required; the merchant must be a known one")
    func validation() async {
        let (viewModel, api, _) = make()
        #expect(await !viewModel.save())
        #expect(viewModel.error(.name) == "Enter a name for the trend.")
        #expect(viewModel.error(.value) == "Choose a merchant.")
        viewModel.merchant = "Nowhere"
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.value) == "No merchant has that name. Pick one from the suggestions.")
        #expect(api.calls.isEmpty)

        viewModel.matchType = .category
        #expect(viewModel.error(.value) == nil)
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.value) == "Choose a category.")
        viewModel.matchType = .note
        viewModel.text = "   "
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.value) == "Enter the text to look for.")
    }

    @Test("Only the field for the chosen match is sent, trimmed")
    func drafts() {
        let (viewModel, _, _) = make()
        viewModel.name = "  Cafe visits "
        viewModel.merchant = " CAFE "
        viewModel.categoryID = Fixture.food.id
        viewModel.text = "lunch"
        viewModel.measure = .count
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe visits", matchType: .merchant, merchantID: "m-cafe",
                                                      measure: .count))
        viewModel.matchType = .category
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe visits", matchType: .category, categoryID: "c-food",
                                                      measure: .count))
        viewModel.matchType = .note
        viewModel.text = " lunch "
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe visits", matchType: .note, matchText: "lunch",
                                                      measure: .count))
    }

    @Test("A merchant or note trend can be narrowed to a category or split by category, not both")
    func categoryOptions() {
        let (viewModel, _, _) = make()
        viewModel.name = "Cafe"
        viewModel.merchant = "Cafe"
        #expect(viewModel.showsCategoryOptions && viewModel.canSplit && viewModel.canPickFilterCategory)

        viewModel.filterCategoryID = Fixture.food.id
        #expect(!viewModel.canSplit)
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe", matchType: .merchant, merchantID: "m-cafe",
                                                      categoryID: "c-food", measure: .amount))

        viewModel.splitByCategory = true
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.filter) == "Pick a category or split by category, not both.")

        viewModel.filterCategoryID = ""
        #expect(viewModel.error(.filter) == nil && !viewModel.canPickFilterCategory)
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe", matchType: .merchant, merchantID: "m-cafe",
                                                      splitByCategory: true, measure: .amount))

        // A category trend has neither; leftovers from another match type are not sent.
        viewModel.matchType = .category
        viewModel.categoryID = Fixture.fun.id
        viewModel.filterCategoryID = Fixture.food.id
        #expect(!viewModel.showsCategoryOptions)
        #expect(viewModel.draft() == SavedTrendDraft(name: "Cafe", matchType: .category, categoryID: "c-fun",
                                                      measure: .amount))
    }

    @Test("The time range defaults to the last twelve months; since a date needs a date from 100 years ago to today")
    func timeRange() {
        let (viewModel, _, _) = make()
        viewModel.name = "Notes"
        viewModel.matchType = .note
        viewModel.text = "shop"
        #expect(viewModel.range == .last12 && !viewModel.showsSinceDate)
        #expect(viewModel.sinceDate == "2025-04-01")

        viewModel.range = .last24
        #expect(viewModel.draft()?.range == .last24 && viewModel.draft()?.sinceDate == nil)

        viewModel.range = .since
        #expect(viewModel.showsSinceDate)
        viewModel.sinceDate = "2026-03-16"
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.since) == "Choose a date on or before today.")
        viewModel.sinceDate = "1926-03-31"
        #expect(viewModel.draft() == nil)
        #expect(viewModel.error(.since) == "Choose a date on or after \(Formats.current.date("1926-04-01")).")
        viewModel.sinceDate = "2026-03-15"
        #expect(viewModel.draft() == SavedTrendDraft(name: "Notes", matchType: .note, matchText: "shop", range: .since,
                                                      sinceDate: "2026-03-15", measure: .amount))
        viewModel.range = .all
        #expect(viewModel.error(.since) == nil)
        #expect(viewModel.draft()?.sinceDate == nil)
    }

    @Test("Saving creates the trend and hands it back")
    func save() async {
        let (viewModel, api, created) = make()
        viewModel.name = "Cafe"
        viewModel.merchant = "Cafe"
        #expect(await viewModel.save())
        #expect(api.calls == ["createSavedTrend:Cafe"])
        #expect(created.trends.map(\.name) == ["Cafe"])
    }

    @Test("Editing pre-fills the trend and saves an update, not a create, with cleared fields")
    func edit() async {
        let trend = SavedTrend(id: "t", name: "Cafe food", matchType: .merchant, merchantID: Fixture.cafe.id,
                               categoryID: Fixture.food.id, range: .since, sinceDate: "2026-01-01",
                               measure: .count, sortOrder: 0)
        let (_, api, _) = make { $0.savedTrends = [trend] }
        let saved = CreatedLog()
        let viewModel = NewTrendViewModel(categories: Fixture.categories, merchants: [Fixture.cafe, Fixture.store],
                                          api: api, today: "2026-03-15", editing: trend,
                                          onSaved: { saved.trends.append($0) })
        #expect(viewModel.isEditing)
        #expect(viewModel.name == "Cafe food" && viewModel.merchant == "Cafe" && viewModel.matchType == .merchant)
        #expect(viewModel.filterCategoryID == Fixture.food.id && viewModel.range == .since)
        #expect(viewModel.sinceDate == "2026-01-01" && viewModel.measure == .count)

        viewModel.filterCategoryID = ""
        viewModel.range = .last6
        #expect(await viewModel.save())
        #expect(api.calls == ["updateSavedTrend:t"])
        #expect(api.with { $0.trendUpdates.first?.draft }
            == SavedTrendDraft(name: "Cafe food", matchType: .merchant, merchantID: Fixture.cafe.id, range: .last6,
                               measure: .count))
        #expect(saved.trends.map(\.id) == ["t"])
    }

    @Test("Editing to a name another trend uses shows on the name field")
    func editNameTaken() async {
        let first = SavedTrend(id: "a", name: "Cafe", matchType: .note, merchantID: nil, categoryID: nil,
                               matchText: "x", measure: .amount, sortOrder: 0)
        let second = SavedTrend(id: "b", name: "Notes", matchType: .note, merchantID: nil, categoryID: nil,
                                matchText: "y", measure: .amount, sortOrder: 1)
        let (_, api, _) = make { $0.savedTrends = [first, second] }
        let viewModel = NewTrendViewModel(categories: Fixture.categories, merchants: [], api: api,
                                          today: "2026-03-15", editing: second, onSaved: { _ in })
        viewModel.name = "cafe"
        #expect(await !viewModel.save())
        #expect(viewModel.error(.name) == "A trend with this name already exists.")
    }

    @Test("A name already in use shows on the name field")
    func nameTaken() async {
        let existing = SavedTrend(id: "t", name: "Cafe", matchType: .note, merchantID: nil, categoryID: nil,
                                  matchText: "x", measure: .amount, sortOrder: 0)
        let (viewModel, _, created) = make { $0.savedTrends = [existing] }
        viewModel.name = "cafe"
        viewModel.merchant = "Cafe"
        #expect(await !viewModel.save())
        #expect(viewModel.error(.name) == "A trend with this name already exists.")
        #expect(viewModel.errorMessage == nil)
        #expect(created.trends.isEmpty)
    }

    @Test("Merchant suggestions match what's typed, case-insensitively")
    func suggestions() {
        let (viewModel, _, _) = make()
        #expect(viewModel.merchantSuggestions.count == 2)
        viewModel.merchant = "co"
        #expect(viewModel.merchantSuggestions == [Fixture.store])
    }
}

/// The trends a sheet handed back.
@MainActor
final class CreatedLog {
    var trends: [SavedTrend] = []
}
