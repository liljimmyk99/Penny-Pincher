import Foundation
import Observation

/// The Settings window (⌘,): a System Settings–style sidebar of sections
/// (root AGENTS.md §6.15). Server and Mac app work signed out; every other section reads
/// the signed-in person's data and is rebuilt when the account changes.
@MainActor
@Observable
final class SettingsViewModel {
    @ObservationIgnored private let session: SessionService?
    @ObservationIgnored private let main: MainViewModel?
    @ObservationIgnored private let api: LedgerAPI?
    @ObservationIgnored private let saver: FileSaver
    @ObservationIgnored private var cachedAccount: AccountSettingsViewModel?
    @ObservationIgnored private var cachedLayout: LayoutSettingsViewModel?
    @ObservationIgnored private var cachedPreferences: PreferencesSettingsViewModel?
    @ObservationIgnored private var cachedMerchants: MerchantsSettingsViewModel?
    @ObservationIgnored private var cachedTemplates: TemplatesSettingsViewModel?
    @ObservationIgnored private var cachedData: DataSettingsViewModel?
    let navigator: SettingsNavigator
    let server: ServerSettingsViewModel
    /// Settings › Mac app; nil only where no Mac settings were built (tests).
    let macApp: MacAppSettingsViewModel?
    let sections = SettingsSection.allCases

    /// Creates the window's view model. Each section's own is built when it is first shown.
    /// - Parameters:
    ///   - session: The sign-in state; nil when the app isn't set up.
    ///   - main: The main window, whose screens reload after a change here.
    ///   - api: The API the sections use.
    ///   - navigator: Which section to show.
    ///   - server: The Server section.
    ///   - saver: Asks where to save an export; tests pass a fake.
    ///   - macApp: The Mac app section; nil only in tests.
    init(session: SessionService?, main: MainViewModel?, api: LedgerAPI?,
         navigator: SettingsNavigator, server: ServerSettingsViewModel, saver: FileSaver = .savePanel,
         macApp: MacAppSettingsViewModel? = nil) {
        self.session = session
        self.main = main
        self.api = api
        self.saver = saver
        self.navigator = navigator
        self.server = server
        self.macApp = macApp
    }

    var selection: SettingsSection? {
        get { navigator.section }
        set { if let newValue { navigator.section = newValue } }
    }

    var detailSection: SettingsSection { navigator.section }

    var isSignedIn: Bool { session?.account != nil }

    /// Signed out, only Server can be used.
    /// - Parameter section: The section.
    /// - Returns: True when it needs a signed-in account and there is none.
    func isLocked(_ section: SettingsSection) -> Bool {
        section.needsSignIn && !isSignedIn
    }

    var account: AccountSettingsViewModel? {
        guard let session, let api, let account = session.account else { return nil }
        if let cachedAccount, cachedAccount.accountID == account.id { return cachedAccount }
        let created = AccountSettingsViewModel(session: session, api: api)
        cachedAccount = created
        return created
    }

    var preferences: PreferencesSettingsViewModel? {
        guard let workspace = main?.workspace else { return nil }
        if let cachedPreferences, cachedPreferences.accountID == workspace.accountID { return cachedPreferences }
        let created = PreferencesSettingsViewModel(accountID: workspace.accountID, preferences: workspace.preferences)
        cachedPreferences = created
        return created
    }

    /// The person's display formats; the sections redraw when they change.
    var formats: Formats { main?.formats ?? .defaults }

    var layout: LayoutSettingsViewModel? {
        guard let workspace = main?.workspace else { return nil }
        if let cachedLayout, cachedLayout.accountID == workspace.accountID { return cachedLayout }
        let created = LayoutSettingsViewModel(accountID: workspace.accountID, preferences: workspace.preferences)
        cachedLayout = created
        return created
    }

    var categories: CategoriesViewModel? { main?.workspace?.categories }

    var merchants: MerchantsSettingsViewModel? {
        guard let api, let workspace = main?.workspace else { return nil }
        if let cachedMerchants, cachedMerchants.accountID == workspace.accountID { return cachedMerchants }
        let created = MerchantsSettingsViewModel(api: api, accountID: workspace.accountID)
        created.onChange = { [weak workspace] in
            Task { await workspace?.merchantsChanged() }
        }
        created.onEntriesChanged = { [weak workspace] in workspace?.entriesChanged() }
        cachedMerchants = created
        return created
    }

    var templates: TemplatesSettingsViewModel? {
        guard let api, let workspace = main?.workspace else { return nil }
        if let cachedTemplates, cachedTemplates.accountID == workspace.accountID { return cachedTemplates }
        let created = TemplatesSettingsViewModel(api: api, accountID: workspace.accountID)
        created.onChange = { [weak workspace] in
            Task { await workspace?.templatesChanged() }
        }
        created.openEditor = { [weak main] in main?.selection = .templates }
        cachedTemplates = created
        return created
    }

    var data: DataSettingsViewModel? {
        guard let api, let workspace = main?.workspace else { return nil }
        if let cachedData, cachedData.accountID == workspace.accountID { return cachedData }
        let created = DataSettingsViewModel(api: api, accountID: workspace.accountID,
                                            exporter: ExportViewModel(api: api, saver: saver))
        created.onDataDeleted = { [weak self, weak workspace] in
            await workspace?.dataChanged()
            await self?.cachedTemplates?.load()
            await self?.cachedMerchants?.load()
        }
        cachedData = created
        return created
    }

    /// The window opened: check the server, so an offline banner shows at once.
    func appeared() async {
        await server.check()
    }
}
