import AppKit
import Observation
import SwiftUI

/// The menu bar item and its popover (redesign v2, #348): this month's left
/// over in the menu bar; the popover adds net income and spent, and opens
/// quick add, the main window, Settings or quits. Totals come from the monthly
/// summary (`GET /v1/summaries/monthly/{month}`), reloaded when the popover
/// opens, after a quick add save and when the account changes.
@MainActor
@Observable
final class MenuBarViewModel {
    /// The signed-in account; nil when signed out. The same target quick add uses.
    @ObservationIgnored var target: @MainActor () -> QuickAddTarget?
    /// Shows the quick add panel (App/QuickAddPanel), set by `AppContainer`.
    @ObservationIgnored var onAddEntry: @MainActor () -> Void = {}
    @ObservationIgnored private let today: () -> String
    @ObservationIgnored private let activateApp: @MainActor () -> Void
    @ObservationIgnored private let terminate: @MainActor () -> Void
    @ObservationIgnored private var accountID: String?

    private(set) var summary: MonthlySummary?
    private(set) var errorMessage: String?

    /// Creates the view model; nothing loads until `start()` or `refresh()`.
    /// - Parameters:
    ///   - target: Returns the signed-in account and its API, or nil when signed out.
    ///   - today: Returns today as `YYYY-MM-DD`; tests fix it.
    ///   - activateApp: Brings the app forward; tests pass a fake.
    ///   - terminate: Quits the app; tests pass a fake.
    init(target: @escaping @MainActor () -> QuickAddTarget?,
         today: @escaping () -> String = { CalendarDate.today() },
         activateApp: @escaping @MainActor () -> Void = { NSApp.activate() },
         terminate: @escaping @MainActor () -> Void = { NSApp.terminate(nil) }) {
        self.target = target
        self.today = today
        self.activateApp = activateApp
        self.terminate = terminate
    }

    var isSignedIn: Bool { target() != nil }

    /// The menu bar item's text, "$1,234.56 left"; nil (icon only) when signed
    /// out or before the totals load.
    var labelText: String? {
        guard isSignedIn, let summary else { return nil }
        return String(localized: "menuBar.label \(Money.format(summary.leftOverCents))")
    }

    var monthTitle: String { CalendarDate.monthTitle(summary?.month ?? CalendarDate.month(of: today())) }
    var leftOverText: String { summary.map { Money.format($0.leftOverCents) } ?? "—" }
    /// Red when the month is overspent, as on Summary.
    var leftOverTint: Color { (summary?.leftOverCents ?? 0) < 0 ? .red : .primary }
    var netIncomeText: String { String(localized: "menuBar.netIncome \(summary.map { Money.format($0.combined.netCents) } ?? "—")") }
    var spentText: String { String(localized: "menuBar.spent \(summary.map { Money.format($0.totalCents) } ?? "—")") }

    // MARK: Actions

    /// Follows sign-in, sign-out and account changes so the label stays right
    /// without opening the popover. Called once by the real app.
    func start() {
        let current = withObservationTracking { target()?.accountID } onChange: { [weak self] in
            Task { @MainActor in self?.start() }
        }
        guard current != accountID else { return }
        accountID = current
        summary = nil
        errorMessage = nil
        if current != nil { Task { await refresh() } }
    }

    /// Loads the current month's totals. A failure keeps the last totals and says why.
    func refresh() async {
        guard let target = target() else {
            summary = nil
            return
        }
        do throws(APIError) {
            let loaded = try await target.api.monthlySummary(month: CalendarDate.month(of: today()))
            guard self.target()?.accountID == target.accountID else { return }
            summary = loaded
            errorMessage = nil
        } catch {
            errorMessage = error.userMessage
        }
    }

    /// Opens the quick add panel.
    func addEntry() { onAddEntry() }

    /// Brings the app forward before the view opens the main or Settings window.
    func activate() { activateApp() }

    /// Quits the app.
    func quit() { terminate() }
}
