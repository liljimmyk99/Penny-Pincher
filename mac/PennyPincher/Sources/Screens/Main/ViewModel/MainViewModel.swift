import AppKit
import Observation
import SwiftUI

/// The signed-in window: sidebar selection (starting on the "Open the app on"
/// preference) and visibility (from Settings › Layout's "Start with sidebar
/// collapsed"), the account footer and its menu.
@MainActor
@Observable
final class MainViewModel {
    @ObservationIgnored private let session: SessionService
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let openURL: @MainActor (URL) -> Void
    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let importEvents: ImportEventSource
    @ObservationIgnored private let notifier: FinishNotifier
    /// The current account's screens; rebuilt when the account changes.
    @ObservationIgnored private var cachedWorkspace: Workspace?
    let adminURL: URL
    /// Opens the Settings window at a section (Summary's "Check your categories").
    let navigator: SettingsNavigator
    let exporter: ExportViewModel
    var showsExport = false
    /// Asks which template to apply (⇧⌘T).
    var choosesTemplate = false
    private(set) var passwordChanger: ChangePasswordViewModel?
    var showsChangePassword: Bool {
        get { passwordChanger != nil }
        set { if !newValue { passwordChanger = nil } }
    }
    let sidebarItems = SidebarItem.allCases

    var selection: SidebarItem? = .summary {
        didSet { if selection != oldValue { navigatedFor = account?.id } }
    }
    /// The account that has moved off the start screen, so late preferences don't pull it away.
    @ObservationIgnored private var navigatedFor: String?

    /// Per visit: the window starts from the `nav_collapsed` preference, and
    /// ⌃⌘S or the toolbar button change it until the next launch.
    var isSidebarCollapsed = false
    @ObservationIgnored private var appliedStartFor: String?
    /// How long a month must stay open before it is saved as the last viewed one (web: 800 ms).
    @ObservationIgnored private let recordDelay: Duration

    /// Creates the window's view model. The screens themselves are built when an account is signed
    /// in.
    /// - Parameters:
    ///   - session: The sign-in state.
    ///   - api: The API every screen uses.
    ///   - adminURL: The web admin dashboard.
    ///   - importEvents: Streams an import's progress.
    ///   - notifier: Tells the person an import ended while the app was in the background.
    ///   - navigator: Opens the Settings window at a section.
    ///   - defaults: Where per-Mac conveniences are kept.
    ///   - saver: Asks where to save an export; tests pass a fake.
    ///   - recordDelay: How long a month must stay open before it is saved as the last viewed one.
    ///   - openURL: Opens a web page; tests pass a fake.
    init(
        session: SessionService,
        api: LedgerAPI,
        adminURL: URL,
        importEvents: ImportEventSource = NoImportEvents(),
        notifier: FinishNotifier = .silent,
        navigator: SettingsNavigator = SettingsNavigator(),
        defaults: UserDefaults = .standard,
        saver: FileSaver = .savePanel,
        recordDelay: Duration = .milliseconds(800),
        openURL: @escaping @MainActor (URL) -> Void = { NSWorkspace.shared.open($0) }
    ) {
        self.session = session
        self.api = api
        self.importEvents = importEvents
        self.notifier = notifier
        self.adminURL = adminURL
        self.navigator = navigator
        exporter = ExportViewModel(api: api, saver: saver)
        self.defaults = defaults
        self.openURL = openURL
        self.recordDelay = recordDelay
    }

    // MARK: Sidebar

    /// The split view's columns; ⌃⌘S and the toolbar button change it.
    var columnVisibility: NavigationSplitViewVisibility {
        get { isSidebarCollapsed ? .detailOnly : .all }
        set { isSidebarCollapsed = newValue == .detailOnly }
    }

    var detailItem: SidebarItem { selection ?? .summary }

    /// Opens the window the way the preferences say, once per account.
    func applyStartPreferences() async {
        guard let workspace, appliedStartFor != workspace.accountID else { return }
        // Another account's screen doesn't carry over: Summary until this one's preferences arrive.
        if navigatedFor != workspace.accountID {
            selection = .summary
            navigatedFor = nil
        }
        do throws(APIError) {
            try await workspace.preferences.load()
        } catch {
            return
        }
        guard appliedStartFor != workspace.accountID else { return }
        appliedStartFor = workspace.accountID
        isSidebarCollapsed = workspace.preferences.preferences.navCollapsed
        if navigatedFor != workspace.accountID {
            selection = workspace.preferences.preferences.openOn.sidebarItem
        }
        // The landing month applies whichever screen opens, before a month is saved as last viewed.
        await workspace.summary.start()
    }

    var showsUnconfirmed: Bool { workspace?.preferences.preferences.showUnconfirmed ?? true }

    /// The person's display formats; the detail area redraws when they change.
    var formats: Formats { workspace?.preferences.formats ?? .defaults }

    /// The month on screen when the screen shows one (Summary, Add entries,
    /// Transactions), which is what "Last viewed" remembers; nil elsewhere.
    var viewedMonth: String? {
        guard let workspace, canChangeMonth else { return nil }
        return workspace.month.month
    }

    /// Saves the month on screen as `last_viewed_month` once it has been open a
    /// moment (a newer month cancels the wait) and Summary has read the landing month.
    func recordViewedMonth() async {
        guard let month = viewedMonth, let workspace else { return }
        try? await Task.sleep(for: recordDelay)
        guard !Task.isCancelled, viewedMonth == month else { return }
        if !workspace.summary.hasStarted { return }
        await workspace.preferences.recordLastViewed(month)
    }

    /// What the menu bar quick add saves to: the signed-in account (nil when
    /// signed out). A save reloads Summary and Transactions.
    var quickAddTarget: QuickAddTarget? {
        guard let workspace else { return nil }
        return QuickAddTarget(accountID: workspace.accountID, api: api) { [weak workspace] in
            workspace?.entriesChanged()
        }
    }

    /// What the Settings window's sections use.
    var settingsAPI: LedgerAPI { api }

    // MARK: Screens

    /// The screens for the signed-in account (nil when signed out).
    var workspace: Workspace? {
        guard let account else { return nil }
        if let cachedWorkspace, cachedWorkspace.accountID == account.id { return cachedWorkspace }
        let created = Workspace(accountID: account.id, api: api, importEvents: importEvents, notifier: notifier, defaults: defaults)
        connect(created)
        cachedWorkspace = created
        return created
    }

    /// Lets Summary, Yearly and Trends send the person to another screen.
    /// - Parameter workspace: The account's new screens.
    private func connect(_ workspace: Workspace) {
        workspace.importer.openYearly = { [weak self] in self?.selection = .yearly }
        workspace.summary.navigate = { [weak self] item in self?.selection = item }
        workspace.summary.openCategories = { [weak self] in self?.navigator.open(.categories) }
        workspace.summary.review = { [weak self, weak workspace] in
            workspace?.transactions.showUnconfirmedOnly = true
            self?.selection = .transactions
        }
        workspace.summary.openLabel = { [weak self, weak workspace] id in
            guard let transactions = workspace?.transactions else { return }
            transactions.showUnconfirmedOnly = false
            transactions.refundFilter = nil
            transactions.categoryFilter = nil
            transactions.search = ""
            transactions.labelFilter = id
            self?.selection = .transactions
        }
        workspace.yearly.openMonth = { [weak self, weak workspace] month in
            workspace?.month.month = month
            self?.selection = .summary
        }
        workspace.transactions.openSearch = { [weak self, weak workspace] query in
            guard let workspace else { return }
            self?.selection = .search
            Task { await workspace.search.setFilter(SearchFilter(query: query, kind: .expense)) }
        }
        workspace.trends.custom.openTransactions = { [weak self, weak workspace] link in
            guard let workspace else { return }
            workspace.transactions.showUnconfirmedOnly = false
            workspace.transactions.refundFilter = nil
            workspace.transactions.labelFilter = nil
            workspace.transactions.categoryFilter = link.categoryID
            workspace.transactions.search = link.search ?? ""
            workspace.month.month = link.month
            self?.selection = .transactions
        }
    }

    /// View ▸ Previous/Next Month works on the screens that show a month (Summary, Add entries, Transactions).
    var canChangeMonth: Bool {
        account != nil && (detailItem == .summary || detailItem == .addEntries || detailItem == .transactions)
    }

    /// View ▸ Previous Month: moves the shared month back, on screens that show one.
    func previousMonth() {
        guard canChangeMonth else { return }
        workspace?.month.previous()
    }

    /// View ▸ Next Month: moves the shared month forward, on screens that show one.
    func nextMonth() {
        guard canChangeMonth else { return }
        workspace?.month.next()
    }

    // MARK: Import review (Edit ▸ Undo and Redo)

    /// While an import is in review on the Import screen, Edit ▸ Undo and Redo step through its edits.
    var importReviewUndo: Bool { detailItem == .importData && (workspace?.importer.canUndoReviewEdit ?? false) }
    var importReviewRedo: Bool { detailItem == .importData && (workspace?.importer.canRedoReviewEdit ?? false) }
    var isReviewingImport: Bool { detailItem == .importData && workspace?.importer.stage == .review }

    /// Edit ▸ Undo while reviewing an import.
    func undoImportReview() { workspace?.importer.undoReviewEdit() }
    /// Edit ▸ Redo while reviewing an import.
    func redoImportReview() { workspace?.importer.redoReviewEdit() }

    // MARK: Account

    var account: Account? { session.account }
    var isAdmin: Bool { account?.isAdmin ?? false }
    var accountName: String { account?.name ?? String(localized: "account.fallbackName") }
    var accountInitial: String { account?.initial ?? "?" }

    var roleTitle: String {
        isAdmin ? String(localized: "account.role.admin") : String(localized: "account.role.member")
    }

    var signedInText: String? {
        account.map { String(localized: "account.signedIn \($0.username)") }
    }

    var accountAccessibilityLabel: String {
        String(localized: "account.accessibility \(accountName) \(roleTitle)")
    }

    var canAddEntries: Bool { account != nil }

    // MARK: Actions

    /// File ▸ New Expense (⌘N).
    func newExpense() {
        guard canAddEntries else { return }
        selection = .addEntries
        workspace?.addEntries.requestFocus()
    }

    /// Edit ▸ Find (⌘F): opens Search with the toolbar field focused.
    func findEntries() {
        guard canAddEntries else { return }
        selection = .search
        workspace?.search.requestFocus()
    }

    var canUndoBulkEdit: Bool { detailItem == .search && (workspace?.search.canUndo ?? false) }
    var canRedoBulkEdit: Bool { detailItem == .search && (workspace?.search.canRedo ?? false) }
    var isSearching: Bool { detailItem == .search }
    /// Edit ▸ Undo on Search: takes back the newest bulk edit or delete.
    func undoBulkEdit() { Task { await workspace?.search.undo() } }
    /// Edit ▸ Redo on Search: repeats the bulk edit or delete undone last.
    func redoBulkEdit() { Task { await workspace?.search.redo() } }

    /// The banner's View/Try again.
    func showImport() {
        selection = .importData
    }

    /// Hides the finished or stopped import's banner.
    func dismissImportBanner() {
        workspace?.importTracker.dismissBanner()
    }

    var importBanner: ImportTracker.Banner? { workspace?.importTracker.banner }
    var importProgress: ImportProgress? { workspace?.importTracker.progress }

    /// Picks up an import that was already running when the window opened.
    func resumeImport() async {
        await workspace?.importTracker.resume()
    }

    /// Opens the export sheet without its last error.
    func openExport() {
        exporter.reset()
        showsExport = true
    }

    /// Fetches the file and saves it; the sheet closes once it is saved.
    func export() async {
        if await exporter.export() { showsExport = false }
    }

    /// The admin dashboard is web-only (mac/AGENTS.md); open it in the browser.
    func openAdminDashboard() {
        guard isAdmin else { return }
        openURL(adminURL)
    }

    /// Opens the Change password sheet with a fresh form, which closes itself when done.
    func openChangePassword() {
        passwordChanger = ChangePasswordViewModel(session: session, mode: .sheet) { [weak self] in
            self?.passwordChanger = nil
        }
    }

    /// Signs out at once.
    func signOut() {
        session.signOut()
    }
}
