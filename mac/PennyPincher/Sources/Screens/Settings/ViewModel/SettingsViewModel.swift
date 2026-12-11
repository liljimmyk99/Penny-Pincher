import Foundation
import Observation

/// The Settings window (⌘,): a System Settings–style sidebar of sections
/// (root AGENTS.md §6.15). Server works signed out; every other section reads
/// the signed-in person's data and is rebuilt when the account changes.
@MainActor
@Observable
final class SettingsViewModel {
    @ObservationIgnored private let session: SessionService?
    @ObservationIgnored private let main: MainViewModel?
    @ObservationIgnored private let api: SettingsAPI?
    @ObservationIgnored private var cachedAccount: AccountSettingsViewModel?
    @ObservationIgnored private var cachedLayout: LayoutSettingsViewModel?
    @ObservationIgnored private var cachedPreferences: PreferencesSettingsViewModel?
    let navigator: SettingsNavigator
    let server: ServerSettingsViewModel
    let sections = SettingsSection.allCases

    init(session: SessionService?, main: MainViewModel?, api: SettingsAPI?,
         navigator: SettingsNavigator, server: ServerSettingsViewModel) {
        self.session = session
        self.main = main
        self.api = api
        self.navigator = navigator
        self.server = server
    }

    var selection: SettingsSection? {
        get { navigator.section }
        set { if let newValue { navigator.section = newValue } }
    }

    var detailSection: SettingsSection { navigator.section }

    var isSignedIn: Bool { session?.account != nil }

    /// Signed out, only Server can be used.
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

    /// The window opened: check the server, so an offline banner shows at once.
    func appeared() async {
        await server.check()
    }
}
