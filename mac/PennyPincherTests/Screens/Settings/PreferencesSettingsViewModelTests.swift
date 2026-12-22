import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings › Preferences")
struct PreferencesSettingsViewModelTests {
    /// The Preferences section over a fresh API. Nothing is loaded yet.
    /// - Parameter change: Sets up the API's data.
    /// - Returns: The view model, the preferences behind it and the API.
    private func make(_ change: (inout FakeLedgerAPI.State) -> Void = { _ in })
        -> (PreferencesSettingsViewModel, PreferencesService, FakeLedgerAPI) {
        let api = FakeLedgerAPI()
        api.with(change)
        // Formats stay out of the process-wide value, since suites run in parallel.
        let service = PreferencesService(api: api, publishFormats: { _ in })
        return (PreferencesSettingsViewModel(accountID: "u-1", preferences: service), service, api)
    }

    @Test("Shows the saved choices and a preview in them")
    func loads() async {
        let (viewModel, _, _) = make {
            $0.preferences.currencySymbol = "€"
            $0.preferences.numberFormat = .dotComma
            $0.preferences.dateFormat = .dmy
            $0.preferences.weekStart = .monday
            $0.preferences.landingMonth = .lastViewed
            $0.preferences.incomeView = .gross
        }
        #expect(viewModel.previewText == "12/31/2026 · $1,234.56 · refund \u{2212}$12.50 · week starts Sunday")
        await viewModel.load()
        #expect(viewModel.currencySymbol == "€" && viewModel.numberFormat == .dotComma)
        #expect(viewModel.dateFormat == .dmy && viewModel.weekStart == .monday)
        #expect(viewModel.landingMonth == .lastViewed && viewModel.incomeView == .gross)
        #expect(viewModel.previewText == "31/12/2026 · €1.234,56 · refund \u{2212}€12,50 · week starts Monday")
        #expect(viewModel.errorMessage == nil)
    }

    @Test("Each change is sent at once", arguments: [
        PreferencesUpdate(currencySymbol: "CA$"),
        PreferencesUpdate(numberFormat: .spaceComma),
        PreferencesUpdate(dateFormat: .iso),
        PreferencesUpdate(weekStart: .monday),
        PreferencesUpdate(landingMonth: .lastViewed),
        PreferencesUpdate(incomeView: .taxable),
    ])
    func saves(update: PreferencesUpdate) async {
        let (viewModel, service, api) = make()
        await viewModel.load()
        await viewModel.save(update)
        #expect(api.with { $0.preferenceUpdates } == [update])
        #expect(service.preferences == Preferences.defaults.applying(update))
        #expect(viewModel.errorMessage == nil)
    }

    @Test("The preview follows each number and date format", arguments: [
        (Preferences.NumberFormat.spaceComma, Preferences.DateFormat.iso,
         "2026-12-31 · $1\u{202F}234,56 · refund \u{2212}$12,50 · week starts Sunday"),
        (.commaDot, .dmy, "31/12/2026 · $1,234.56 · refund \u{2212}$12.50 · week starts Sunday"),
    ])
    func preview(number: Preferences.NumberFormat, date: Preferences.DateFormat, expected: String) async {
        let (viewModel, _, _) = make()
        await viewModel.save(PreferencesUpdate(numberFormat: number))
        await viewModel.save(PreferencesUpdate(dateFormat: date))
        #expect(viewModel.previewText == expected)
    }

    @Test("A refused change is put back and its error shown")
    func reverts() async {
        let (viewModel, _, api) = make()
        await viewModel.load()
        api.with { $0.failures["updatePreferences"] = .network() }
        await viewModel.save(PreferencesUpdate(dateFormat: .iso))
        #expect(viewModel.dateFormat == .mdy)
        #expect(viewModel.previewText.hasPrefix("12/31/2026"))
        #expect(viewModel.errorMessage != nil)

        api.with { $0.failures = [:] }
        await viewModel.save(PreferencesUpdate(dateFormat: .iso))
        #expect(viewModel.dateFormat == .iso)
        #expect(viewModel.errorMessage == nil)
    }

    @Test("A load that fails shows its error")
    func loadFails() async {
        let (viewModel, _, _) = make { $0.failures["preferences"] = .network() }
        await viewModel.load()
        #expect(viewModel.errorMessage != nil)
    }

    @Test("The currency symbol is 1 to 4 characters", arguments: [
        ("$", true), ("CA$", true), ("ABCD", true), ("", false), ("ABCDE", false), (" $", false),
    ])
    func symbolLength(symbol: String, valid: Bool) async {
        #expect(PreferencesSettingsViewModel.isValidSymbol(symbol) == valid)
        let (viewModel, _, api) = make()
        await viewModel.save(PreferencesUpdate(currencySymbol: symbol))
        #expect(api.with { $0.preferenceUpdates }.isEmpty == !valid)
        #expect((viewModel.errorMessage != nil) == !valid)
    }

    @Test("Offers the web's symbols plus the person's own")
    func symbolOptions() async {
        let (viewModel, _, _) = make { $0.preferences.currencySymbol = "kr" }
        #expect(viewModel.symbolOptions.map(\.symbol) == ["$", "€", "£", "¥", "CA$"])
        await viewModel.load()
        #expect(viewModel.symbolOptions.map(\.symbol) == ["$", "€", "£", "¥", "CA$", "kr"])
        #expect(viewModel.symbolOptions[0].title == "$ US dollar")
    }
}

@MainActor
@Suite("Preferences service: formats")
struct PreferencesServiceFormatsTests {
    @Test("Hands the formats on when they load and whenever they change")
    func publishes() async throws {
        let api = FakeLedgerAPI()
        api.with { $0.preferences.currencySymbol = "£" }
        var published: [Formats] = []
        let service = PreferencesService(api: api, publishFormats: { published.append($0) })
        try await service.load()
        #expect(service.formats == Formats(symbol: "£"))
        #expect(published.last == Formats(symbol: "£"))

        let count = published.count
        try await service.update(PreferencesUpdate(navCollapsed: true))
        #expect(published.count == count)

        try await service.update(PreferencesUpdate(weekStart: .monday))
        #expect(published.last == Formats(symbol: "£", weekStart: .monday))

        api.with { $0.failures["updatePreferences"] = .network() }
        _ = try? await service.update(PreferencesUpdate(dateFormat: .iso))
        #expect(service.formats == Formats(symbol: "£", weekStart: .monday))
        #expect(published.last == Formats(symbol: "£", weekStart: .monday))
    }

    @Test("Two loads at once share one request")
    func sharesLoad() async throws {
        let api = FakeLedgerAPI()
        let service = PreferencesService(api: api, publishFormats: { _ in })
        async let first: Void = service.load()
        async let second: Void = service.load()
        _ = try await (first, second)
        #expect(api.calls.filter { $0 == "preferences" }.count == 1)
        #expect(service.isLoaded)
    }
}
