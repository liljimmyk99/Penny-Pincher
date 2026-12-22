import Foundation
import Observation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Menu bar popover")
struct MenuBarViewModelTests {
    /// Who is signed in, changed by the tests; nil is signed out.
    @Observable
    final class Account {
        var id: String? = "u1"
    }

    /// A month's summary with one income entry and no categories.
    /// - Parameters:
    ///   - month: `YYYY-MM`.
    ///   - net: Net income in integer cents.
    ///   - spent: Total spent in integer cents.
    /// - Returns: The summary.
    static func summary(month: String = "2026-10", net: Int = 300_000, spent: Int = 120_050) -> MonthlySummary {
        MonthlySummary(month: month, sources: [],
                       combined: IncomeTotals(grossCents: net + 50_000, grossTaxableCents: net + 40_000, netCents: net, entryCount: 1),
                       categories: [], totalCents: spent, savingCents: 0, previousMonthTotalCents: 0,
                       leftOverCents: net - spent, unconfirmedExpenseCount: 0, unconfirmedIncomeCount: 0,
                       applies: [], isEmpty: false)
    }

    /// A menu bar view model on 14 October 2026. Nothing is loaded yet.
    /// - Parameters:
    ///   - summary: The summary its API returns.
    ///   - account: Who is signed in; its id can change or be nil during a test.
    ///   - change: Changes the API's data further.
    /// - Returns: The view model and its API.
    private func make(_ summary: MonthlySummary = Self.summary(), account: Account = Account(),
                      change: (inout FakeLedgerAPI.State) -> Void = { _ in }) -> (MenuBarViewModel, FakeLedgerAPI) {
        let api = Fixture.ledger { state in
            state.monthly[summary.month] = summary
            change(&state)
        }
        let viewModel = MenuBarViewModel(
            target: { account.id.map { QuickAddTarget(accountID: $0, api: api, onSaved: {}) } },
            today: { "2026-10-14" }, activateApp: {}, terminate: {}
        )
        return (viewModel, api)
    }

    @Test("Shows the current month's left over, net income and spent")
    func totals() async {
        let (viewModel, api) = make()
        await viewModel.refresh()
        #expect(api.calls == ["monthlySummary:2026-10"])
        #expect(viewModel.labelText == "$1,799.50 left")
        #expect(viewModel.monthTitle == "October 2026")
        #expect(viewModel.leftOverText == "$1,799.50")
        #expect(viewModel.netIncomeText == "Net income $3,000.00")
        #expect(viewModel.spentText == "Spent $1,200.50")
        #expect(viewModel.leftOverTint == .primary)
    }

    @Test("An overspent month shows a negative left over in red")
    func overspent() async {
        let (viewModel, _) = make(Self.summary(net: 100_000, spent: 150_000))
        await viewModel.refresh()
        #expect(viewModel.labelText == "−$500.00 left")
        #expect(viewModel.leftOverTint == .red)
    }

    @Test("Before the totals load the label is the icon alone")
    func notLoaded() {
        let (viewModel, _) = make()
        #expect(viewModel.isSignedIn)
        #expect(viewModel.labelText == nil)
        #expect(viewModel.leftOverText == "—")
        #expect(viewModel.monthTitle == "October 2026")
    }

    @Test("Signed out, it shows no amount and calls nothing")
    func signedOut() async {
        let account = Account()
        account.id = nil
        let (viewModel, api) = make(account: account)
        await viewModel.refresh()
        #expect(!viewModel.isSignedIn)
        #expect(viewModel.labelText == nil)
        #expect(api.calls.isEmpty)
    }

    @Test("Signing out hides the amount even before the next refresh")
    func signsOut() async {
        let account = Account()
        let (viewModel, _) = make(account: account)
        await viewModel.refresh()
        account.id = nil
        #expect(viewModel.labelText == nil)
    }

    @Test("Follows sign-in and sign-out to load or clear the totals")
    func followsAccount() async {
        let account = Account()
        account.id = nil
        let (viewModel, api) = make(account: account)
        viewModel.start()
        await settle()
        #expect(api.calls.isEmpty)

        account.id = "u1"
        await settle()
        #expect(viewModel.labelText == "$1,799.50 left")

        account.id = nil
        await settle()
        #expect(viewModel.summary == nil)
    }

    @Test("A failed refresh keeps the last totals and says why")
    func failure() async {
        let (viewModel, api) = make()
        await viewModel.refresh()
        api.with { $0.failures["monthlySummary:2026-10"] = .network() }
        await viewModel.refresh()
        #expect(viewModel.errorMessage != nil)
        #expect(viewModel.labelText == "$1,799.50 left")

        api.with { $0.failures = [:] }
        await viewModel.refresh()
        #expect(viewModel.errorMessage == nil)
    }

    @Test("Actions forward to quick add, the app and quit")
    func actions() {
        final class Log { var calls: [String] = [] }
        let log = Log()
        let viewModel = MenuBarViewModel(target: { nil }, today: { "2026-10-14" },
                                         activateApp: { log.calls.append("activate") },
                                         terminate: { log.calls.append("quit") })
        viewModel.onAddEntry = { log.calls.append("add") }
        viewModel.addEntry()
        viewModel.activate()
        viewModel.quit()
        #expect(log.calls == ["add", "activate", "quit"])
    }
}
