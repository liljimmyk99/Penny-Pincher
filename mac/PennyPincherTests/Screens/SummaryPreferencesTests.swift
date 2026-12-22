import Foundation
import Testing
@testable import PennyPincher

/// Summary's landing month and income view (Settings › Preferences, #260), and
/// saving the month on screen as the last viewed one.
@MainActor
@Suite("Summary preferences")
struct SummaryPreferencesTests {
    let defaults = makeTestDefaults()

    /// A Summary that waits for its preferences, with figures for October and August 2026. Nothing
    /// is loaded yet.
    /// - Parameters:
    ///   - today: Today as `YYYY-MM-DD`; its month is shown first.
    ///   - change: Changes the API's data further.
    /// - Returns: The view model, its preferences and API.
    private func make(today: String = "2026-10-15",
                      _ change: (inout FakeLedgerAPI.State) -> Void = { _ in })
        -> (SummaryViewModel, PreferencesService, FakeLedgerAPI) {
        let api = Fixture.ledger { state in
            state.monthly["2026-10"] = SummaryViewModelTests.summary()
            state.monthly["2026-08"] = SummaryViewModelTests.summary(month: "2026-08")
            change(&state)
        }
        let month = MonthSelection(month: CalendarDate.month(of: today))
        let preferences = PreferencesService(api: api, publishFormats: { _ in })
        let viewModel = SummaryViewModel(api: api, month: month, preferences: preferences, defaults: defaults,
                                         today: { today })
        return (viewModel, preferences, api)
    }

    @Test("Opens on the landing month", arguments: [
        (Preferences.LandingMonth.current, Optional("2026-08"), "2026-10"),
        (.lastViewed, Optional("2026-08"), "2026-08"),
        (.lastViewed, nil, "2026-10"),
        (.lastViewed, Optional("not-a-month"), "2026-10"),
    ])
    func landing(landing: Preferences.LandingMonth, last: String?, expected: String) async {
        let (viewModel, _, api) = make { state in
            state.preferences.landingMonth = landing
            state.preferences.lastViewedMonth = last
        }
        await viewModel.load()
        #expect(viewModel.month.month == expected)
        #expect(viewModel.summary?.month == expected)
        #expect(viewModel.hasStarted)
        #expect(api.calls.filter { $0 == "preferences" }.count == 1)
    }

    @Test("The landing month replaces only the month the window started on")
    func landingKeepsAChosenMonth() async {
        let (viewModel, _, _) = make { state in
            state.preferences.landingMonth = .lastViewed
            state.preferences.lastViewedMonth = "2026-08"
            state.monthly["2026-09"] = SummaryViewModelTests.summary(month: "2026-09")
        }
        viewModel.month.month = "2026-09"
        await viewModel.load()
        #expect(viewModel.month.month == "2026-09")
    }

    @Test("Without preferences to read, Summary starts at once on the current month")
    func noPreferences() async {
        let api = Fixture.ledger { $0.monthly["2026-10"] = SummaryViewModelTests.summary() }
        let viewModel = SummaryViewModel(api: api, month: MonthSelection(month: "2026-10"), defaults: defaults,
                                         today: { "2026-10-15" })
        #expect(viewModel.hasStarted)
        await viewModel.load()
        #expect(viewModel.month.month == "2026-10")
        #expect(!api.calls.contains("preferences"))
    }

    @Test("Compare with last month off drops the change beside categories")
    func compareOff() async {
        let (viewModel, _, _) = make { $0.preferences.compareLastMonth = false }
        await viewModel.load()
        #expect(!viewModel.rankedItems.isEmpty)
        #expect(viewModel.rankedItems.allSatisfy { $0.change == nil })
    }

    @Test("Income shows in the preferred view: the first tile and the source rows", arguments: [
        (Preferences.IncomeView.gross, "Gross income", "$3,000.00"),
        (.taxable, "Taxable income", "$2,700.00"),
        (.net, "Net income", "$2,000.00"),
    ])
    func incomeView(view: Preferences.IncomeView, title: String, value: String) async {
        let (viewModel, _, _) = make { $0.preferences.incomeView = view }
        await viewModel.load()
        #expect(viewModel.incomeView == view)
        #expect(String(localized: viewModel.tiles[0].title) == title)
        #expect(viewModel.tiles[0].valueText == value)
        #expect(viewModel.incomeRows.map(\.valueText) == [value])
        #expect(viewModel.combinedRow?.valueText == value)
    }

    @Test("A changed income view preference applies to the loaded month")
    func changedView() async throws {
        let (viewModel, preferences, _) = make { $0.preferences.incomeView = .gross }
        await viewModel.load()
        try await preferences.update(PreferencesUpdate(incomeView: .net))
        #expect(viewModel.tiles[0].valueText == "$2,000.00")
    }

    @Test("Saves the month on screen as the last viewed one, only once known and when it differs")
    func recordsLastViewed() async throws {
        let (_, preferences, api) = make { $0.preferences.lastViewedMonth = "2026-08" }
        await preferences.recordLastViewed("2026-09")
        #expect(api.with { $0.preferenceUpdates }.isEmpty)

        try await preferences.load()
        await preferences.recordLastViewed("2026-08")
        #expect(api.with { $0.preferenceUpdates }.isEmpty)

        await preferences.recordLastViewed("2026-09")
        #expect(api.with { $0.preferenceUpdates } == [PreferencesUpdate(lastViewedMonth: .some("2026-09"))])
        #expect(preferences.preferences.lastViewedMonth == "2026-09")

        api.with { $0.failures["updatePreferences"] = .network() }
        await preferences.recordLastViewed("2026-07")
        #expect(preferences.preferences.lastViewedMonth == "2026-09")
    }
}
