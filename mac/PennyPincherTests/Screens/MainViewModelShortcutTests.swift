import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Main view model shortcuts")
struct MainViewModelShortcutTests {
    /// A signed-in main window.
    /// - Returns: The view model.
    private func makeViewModel() async -> MainViewModel {
        let (session, _) = await makeSession()
        return MainViewModel(session: session, api: FakeLedgerAPI(), adminURL: URL(string: "https://spend.example.test/admin")!,
                             defaults: makeTestDefaults(), openURL: { _ in })
    }

    @Test("New income and refund open Add entries with the focus where the entry starts")
    func newEntries() async throws {
        let viewModel = await makeViewModel()
        let addEntries = try #require(viewModel.workspace).addEntries

        viewModel.newIncome()
        #expect(viewModel.selection == .addEntries)
        #expect(addEntries.takeFocus() == .incomeGross)

        viewModel.newRefund()
        let focus = addEntries.takeFocus()
        let refund = try #require(addEntries.rows.first { $0.isRefund })
        #expect(focus == .merchant(refund.id))
    }

    @Test("Year, chart and monthly or yearly shortcuts act only where they belong")
    func views() async throws {
        let viewModel = await makeViewModel()
        let workspace = try #require(viewModel.workspace)
        let year = workspace.yearly.year

        viewModel.previousYear()
        #expect(workspace.yearly.year == year, "not on Yearly")
        viewModel.toggleChart()
        #expect(workspace.summary.chartMode == .donut)

        viewModel.toggleYearly()
        #expect(viewModel.selection == .yearly)
        viewModel.previousYear()
        #expect(workspace.yearly.year == year - 1)
        viewModel.showCurrentMonth()
        #expect(workspace.yearly.year == year)
        viewModel.toggleYearly()
        #expect(viewModel.selection == .summary)

        workspace.month.previous()
        viewModel.showCurrentMonth()
        #expect(workspace.month.month == CalendarDate.month(of: CalendarDate.today()))
    }

    @Test("Delete needs one entry selected on Transactions")
    func selection() async throws {
        let viewModel = await makeViewModel()
        let transactions = try #require(viewModel.workspace).transactions
        transactions.selection = ["a"]
        #expect(!viewModel.hasSelectedEntry, "not on Transactions")
        viewModel.go(to: .transactions)
        #expect(viewModel.hasSelectedEntry)
        transactions.incomeSelection = ["b"]
        #expect(!viewModel.hasSelectedEntry)
    }

    @Test("mac/README.md lists every shortcut")
    func readme() throws {
        let url = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../README.md")
        let lines = try String(contentsOf: url, encoding: .utf8).split(separator: "\n").map(String.init)
        for shortcut in MacShortcut.groups.flatMap(\.shortcuts) {
            #expect(lines.contains("| `\(shortcut.keys)` | \(String(localized: shortcut.label)) |"), "\(shortcut.keys)")
        }
    }
}
