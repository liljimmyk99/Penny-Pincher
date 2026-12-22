import Foundation
import Observation

/// Settings › Preferences (root AGENTS.md §6.15, #260): currency symbol,
/// number and date formats, first day of week, and what Summary opens on, with
/// a live preview. Each change is saved at once through `PreferencesService`,
/// shows everywhere straight away, and is put back (with the error) if refused.
@MainActor
@Observable
final class PreferencesSettingsViewModel {
    /// A fixed sample, so the preview shows every part of a format (as on web).
    static let sampleCents = 123_456
    static let sampleRefundCents = -1_250
    static let sampleDate = "2026-12-31"
    /// The API's `CurrencySymbol`: 1 to 4 characters.
    static let symbolLength = 1...4

    @ObservationIgnored private let preferences: PreferencesService
    let accountID: String
    private(set) var errorMessage: String?

    /// Creates the view model.
    /// - Parameters:
    ///   - accountID: The account it belongs to; another account gets a new one.
    ///   - preferences: The account's saved preferences.
    init(accountID: String, preferences: PreferencesService) {
        self.accountID = accountID
        self.preferences = preferences
    }

    private var current: Preferences { preferences.preferences }

    // MARK: Choices

    var currencySymbol: String {
        get { current.currencySymbol }
        set { Task { await save(PreferencesUpdate(currencySymbol: newValue)) } }
    }

    var numberFormat: Preferences.NumberFormat {
        get { current.numberFormat }
        set { Task { await save(PreferencesUpdate(numberFormat: newValue)) } }
    }

    var dateFormat: Preferences.DateFormat {
        get { current.dateFormat }
        set { Task { await save(PreferencesUpdate(dateFormat: newValue)) } }
    }

    var weekStart: Preferences.WeekStart {
        get { current.weekStart }
        set { Task { await save(PreferencesUpdate(weekStart: newValue)) } }
    }

    var landingMonth: Preferences.LandingMonth {
        get { current.landingMonth }
        set { Task { await save(PreferencesUpdate(landingMonth: newValue)) } }
    }

    var incomeView: Preferences.IncomeView {
        get { current.incomeView }
        set { Task { await save(PreferencesUpdate(incomeView: newValue)) } }
    }

    var openOn: Preferences.OpenOn {
        get { current.openOn }
        set { Task { await save(PreferencesUpdate(openOn: newValue)) } }
    }

    var showCents: Bool {
        get { current.showCents }
        set { Task { await save(PreferencesUpdate(showCents: newValue)) } }
    }

    var compareLastMonth: Bool {
        get { current.compareLastMonth }
        set { Task { await save(PreferencesUpdate(compareLastMonth: newValue)) } }
    }

    var showUnconfirmed: Bool {
        get { current.showUnconfirmed }
        set { Task { await save(PreferencesUpdate(showUnconfirmed: newValue)) } }
    }

    /// The web's list, plus the person's own symbol when it isn't one of them.
    var symbolOptions: [CurrencySymbolOption] {
        var options = [
            CurrencySymbolOption(symbol: "$", title: String(localized: "preferences.symbol.usd")),
            CurrencySymbolOption(symbol: "€", title: String(localized: "preferences.symbol.eur")),
            CurrencySymbolOption(symbol: "£", title: String(localized: "preferences.symbol.gbp")),
            CurrencySymbolOption(symbol: "¥", title: String(localized: "preferences.symbol.jpy")),
            CurrencySymbolOption(symbol: "CA$", title: String(localized: "preferences.symbol.cad")),
        ]
        if !options.contains(where: { $0.symbol == current.currencySymbol }) {
            options.append(CurrencySymbolOption(symbol: current.currencySymbol, title: current.currencySymbol))
        }
        return options
    }

    /// "12/31/2026 · $1,234.56 · refund −$12.50 · week starts Sunday", in the chosen formats.
    var previewText: String {
        let formats = Formats(current)
        let date = formats.date(Self.sampleDate)
        let amount = Money.format(Self.sampleCents, formats: formats)
        let refund = Money.format(Self.sampleRefundCents, formats: formats)
        let week = String(localized: formats.weekStart.title)
        return String(localized: "preferences.preview \(date) \(amount) \(refund) \(week)")
    }

    // MARK: Actions

    /// Loads the preferences, showing an error if that fails.
    func load() async {
        do throws(APIError) {
            try await preferences.load()
        } catch {
            errorMessage = error.message
        }
    }

    /// Saves one change; a refused one is put back by the service and its error shown.
    /// - Parameter update: The one preference that changed. A currency symbol is checked first and
    ///   not sent when invalid.
    func save(_ update: PreferencesUpdate) async {
        if let symbol = update.currencySymbol, !Self.isValidSymbol(symbol) {
            errorMessage = String(localized: "preferences.symbol.invalid")
            return
        }
        errorMessage = nil
        do throws(APIError) {
            try await preferences.update(update)
        } catch {
            errorMessage = error.message
        }
    }

    /// Checks a currency symbol.
    /// - Parameter symbol: The symbol.
    /// - Returns: True for 1 to 4 characters with no space around them.
    static func isValidSymbol(_ symbol: String) -> Bool {
        symbol == symbol.trimmingCharacters(in: .whitespacesAndNewlines) && symbolLength.contains(symbol.count)
    }
}
