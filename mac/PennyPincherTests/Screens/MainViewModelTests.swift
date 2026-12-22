import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Main view model")
struct MainViewModelTests {
    let adminURL = URL(string: "https://spend.example.test/admin")!
    let defaults = makeTestDefaults()
    let opened = URLLog()

    /// A signed-in main window that records the pages it would open in `opened`.
    /// - Parameter account: The signed-in account.
    /// - Returns: The view model, its session and the fake behind it.
    private func makeViewModel(_ account: Account = .member) async -> (MainViewModel, SessionService, FakeAuth) {
        let (session, auth) = await makeSession(account)
        let opened = opened
        let viewModel = MainViewModel(session: session, api: FakeLedgerAPI(), adminURL: adminURL, defaults: defaults,
                                      openURL: { opened.urls.append($0) })
        return (viewModel, session, auth)
    }

    @Test("Opens on the \"Open the app on\" screen, unless the person has already moved")
    func openOn() async {
        let (session, _) = await makeSession()
        let api = FakeLedgerAPI()
        api.with { $0.preferences.openOn = .yearly }
        let viewModel = MainViewModel(session: session, api: api, adminURL: adminURL, defaults: defaults, openURL: { _ in })
        #expect(viewModel.selection == .summary)
        await viewModel.applyStartPreferences()
        #expect(viewModel.selection == .yearly)

        let moved = MainViewModel(session: session, api: api, adminURL: adminURL, defaults: defaults, openURL: { _ in })
        moved.selection = .search
        await moved.applyStartPreferences()
        #expect(moved.selection == .search)
    }

    @Test("Starts the sidebar from Settings › Layout; the toggle lasts the visit")
    func collapsed() async {
        let (session, _) = await makeSession()
        let api = FakeLedgerAPI()
        api.with { $0.preferences.navCollapsed = true }
        let viewModel = MainViewModel(session: session, api: api, adminURL: adminURL, defaults: defaults, openURL: { _ in })
        #expect(viewModel.columnVisibility == .all)

        await viewModel.applyStartPreferences()
        #expect(viewModel.columnVisibility == .detailOnly)

        viewModel.columnVisibility = .all
        #expect(!viewModel.isSidebarCollapsed)
        await viewModel.applyStartPreferences()
        #expect(!viewModel.isSidebarCollapsed, "applied once per account")
        #expect(api.with { $0.preferenceUpdates.isEmpty }, "the toggle doesn't change the preference")
    }

    @Test("Summary's categories step opens Settings › Categories & income")
    func openCategories() async {
        let (viewModel, _, _) = await makeViewModel()
        let requests = viewModel.navigator.openRequests
        viewModel.workspace?.summary.openCategories()
        #expect(viewModel.navigator.section == .categories)
        #expect(viewModel.navigator.openRequests == requests + 1)
    }

    @Test("Describes the account")
    func account() async {
        let (member, _, _) = await makeViewModel(.member)
        #expect(member.accountName == "Test Member")
        #expect(member.accountInitial == "T")
        #expect(member.roleTitle == "Member")
        #expect(member.signedInText == "Signed in · member")
        #expect(member.accountAccessibilityLabel == "Account: Test Member, Member")
        #expect(!member.isAdmin)

        let (admin, _, _) = await makeViewModel(.admin)
        #expect(admin.accountName == "admin")
        #expect(admin.roleTitle == "Admin")
        #expect(admin.isAdmin)
    }

    @Test("Opens the web admin dashboard only for admins")
    func adminDashboard() async {
        let (member, _, _) = await makeViewModel(.member)
        member.openAdminDashboard()
        #expect(opened.urls.isEmpty)

        let (admin, _, _) = await makeViewModel(.admin)
        admin.openAdminDashboard()
        #expect(opened.urls == [adminURL])
    }

    @Test("Menu actions")
    func menuActions() async {
        let (viewModel, session, auth) = await makeViewModel()
        #expect(viewModel.canAddEntries)
        viewModel.newExpense()
        #expect(viewModel.selection == .addEntries)

        viewModel.signOut()
        #expect(session.phase == .signedOut(nil))
        await settle()
        #expect(auth.calls == ["signOut"])
        #expect(!viewModel.canAddEntries)
        viewModel.selection = .summary
        viewModel.newExpense()
        #expect(viewModel.selection == .summary)
    }

    @Test("View ▸ Previous/Next Month works on screens that show a month")
    func monthCommands() async throws {
        let (viewModel, _, _) = await makeViewModel()
        let workspace = try #require(viewModel.workspace)
        #expect(viewModel.workspace === workspace)
        let start = workspace.month.month
        viewModel.selection = .yearly
        #expect(!viewModel.canChangeMonth)
        viewModel.nextMonth()
        #expect(workspace.month.month == start)

        viewModel.selection = .transactions
        viewModel.nextMonth()
        #expect(workspace.month.month == CalendarDate.shiftMonth(start, by: 1))
        viewModel.previousMonth()
        viewModel.previousMonth()
        #expect(workspace.month.month == CalendarDate.shiftMonth(start, by: -1))

        viewModel.newExpense()
        #expect(workspace.addEntries.focusRequest == 1)
    }

    @Test("Open in Transactions from Trends shows that month, narrowed to the trend")
    func trendsOpenTransactions() async throws {
        let (viewModel, _, _) = await makeViewModel()
        let workspace = try #require(viewModel.workspace)
        workspace.transactions.showUnconfirmedOnly = true
        workspace.transactions.refundFilter = .refunds
        viewModel.selection = .trends
        workspace.trends.custom.openTransactions(TransactionsLink(month: "2025-03", categoryID: "c-food"))
        #expect(viewModel.selection == .transactions)
        #expect(workspace.month.month == "2025-03")
        #expect(workspace.transactions.categoryFilter == "c-food")
        #expect(workspace.transactions.search.isEmpty)
        #expect(!workspace.transactions.showUnconfirmedOnly && workspace.transactions.refundFilter == nil)

        workspace.trends.custom.openTransactions(TransactionsLink(month: "2025-04", search: "Corner Store"))
        #expect(workspace.transactions.categoryFilter == nil)
        #expect(workspace.transactions.search == "Corner Store")
    }

    @Test("Screens are rebuilt for another account")
    func workspacePerAccount() async throws {
        let (viewModel, session, auth) = await makeViewModel()
        let first = try #require(viewModel.workspace)
        viewModel.signOut()
        #expect(viewModel.workspace == nil)
        _ = auth
        try? await session.signIn(username: "member", password: "test-password")
        #expect(viewModel.workspace?.accountID == first.accountID)
    }

    @Test("Change password opens as a sheet and closes when done")
    func changePasswordSheet() async {
        let (viewModel, session, auth) = await makeViewModel()
        #expect(!viewModel.showsChangePassword)
        viewModel.openChangePassword()
        #expect(viewModel.showsChangePassword)
        let changer = viewModel.passwordChanger
        changer?.current = "old-password-1"
        changer?.new = "new-password-123"
        changer?.repeated = "new-password-123"
        await changer?.submit()
        #expect(auth.calls == ["change:old-password-1>new-password-123"])
        #expect(!viewModel.showsChangePassword)
        #expect(session.account == .member)
    }

    @Test("Sidebar order matches the spec")
    func sidebarOrder() async {
        let (viewModel, _, _) = await makeViewModel()
        #expect(viewModel.sidebarItems.map { String(localized: $0.title) } == [
            "Summary", "Add entries", "Transactions", "Search", "Yearly", "Trends", "Templates", "Import",
        ])
    }
}

/// URLs the view model asked to open.
@MainActor
final class URLLog {
    var urls: [URL] = []
}
