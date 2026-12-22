import Foundation

/// Per-user preferences stored on the server (`Preferences` in api/openapi.yaml,
/// root AGENTS.md §6.15). They follow the person between web and Mac. There is
/// no theme: the app is always dark.
struct Preferences: Equatable, Sendable {
    enum NumberFormat: String, CaseIterable, Sendable { case commaDot = "comma_dot", dotComma = "dot_comma", spaceComma = "space_comma" }
    enum DateFormat: String, CaseIterable, Sendable { case mdy, dmy, iso }
    enum WeekStart: String, CaseIterable, Sendable { case sunday, monday }
    enum LandingMonth: String, CaseIterable, Sendable { case current, lastViewed = "last_viewed" }
    enum IncomeView: String, CaseIterable, Sendable { case gross, taxable, net }
    enum OpenOn: String, CaseIterable, Sendable { case summary, transactions, trends, yearly }

    var currencySymbol = "$"
    var numberFormat = NumberFormat.commaDot
    var dateFormat = DateFormat.mdy
    var weekStart = WeekStart.sunday
    var landingMonth = LandingMonth.current
    /// `YYYY-MM`, nil until a month is opened on any client.
    var lastViewedMonth: String?
    var incomeView = IncomeView.net
    /// Settings › Layout › Start with sidebar collapsed.
    var navCollapsed = false
    /// The screen shown at launch and sign-in.
    var openOn = OpenOn.summary
    /// Display only: inputs always keep cents.
    var showCents = true
    /// The change from last month beside each category on Summary.
    var compareLastMonth = true
    /// Unconfirmed pills; the banner and confirm actions stay either way.
    var showUnconfirmed = true

    /// What a new user gets.
    static let defaults = Preferences()

    /// Applies a change locally, the way the server will.
    /// - Parameter update: The preferences to change; its nil fields are left as they are.
    /// - Returns: A copy with the changes made.
    func applying(_ update: PreferencesUpdate) -> Preferences {
        var next = self
        if let value = update.currencySymbol { next.currencySymbol = value }
        if let value = update.numberFormat { next.numberFormat = value }
        if let value = update.dateFormat { next.dateFormat = value }
        if let value = update.weekStart { next.weekStart = value }
        if let value = update.landingMonth { next.landingMonth = value }
        if let value = update.lastViewedMonth { next.lastViewedMonth = value }
        if let value = update.incomeView { next.incomeView = value }
        if let value = update.navCollapsed { next.navCollapsed = value }
        if let value = update.openOn { next.openOn = value }
        if let value = update.showCents { next.showCents = value }
        if let value = update.compareLastMonth { next.compareLastMonth = value }
        if let value = update.showUnconfirmed { next.showUnconfirmed = value }
        return next
    }
}

/// The preferences being changed (`PreferencesUpdate`): nil leaves one as it is.
/// `lastViewedMonth: .some(nil)` clears it.
struct PreferencesUpdate: Equatable, Sendable {
    var currencySymbol: String?
    var numberFormat: Preferences.NumberFormat?
    var dateFormat: Preferences.DateFormat?
    var weekStart: Preferences.WeekStart?
    var landingMonth: Preferences.LandingMonth?
    var lastViewedMonth: String??
    var incomeView: Preferences.IncomeView?
    var navCollapsed: Bool?
    var openOn: Preferences.OpenOn?
    var showCents: Bool?
    var compareLastMonth: Bool?
    var showUnconfirmed: Bool?
}
