import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings window")
struct SettingsViewModelTests {
    /// The Settings window with a main window behind it and no server address.
    /// - Parameter signedIn: Whether someone is signed in.
    /// - Returns: The view model, its API and session.
    private func make(signedIn: Bool = true) async -> (SettingsViewModel, FakeLedgerAPI, SessionService) {
        let api = FakeLedgerAPI()
        let (session, _) = await makeSession()
        if !signedIn { session.signOut() }
        let navigator = SettingsNavigator()
        let main = MainViewModel(session: session, api: api, adminURL: URL(string: "https://spend.example.test/admin")!,
                                 navigator: navigator, defaults: makeTestDefaults(), openURL: { _ in })
        let server = ServerSettingsViewModel(serverURL: nil, health: FakeHealthChecker(), appVersion: "0.1.0")
        let viewModel = SettingsViewModel(session: session, main: main, api: api, navigator: navigator, server: server)
        return (viewModel, api, session)
    }

    @Test("Sections in order, with Categories & income in Settings")
    func sections() async {
        let (viewModel, _, _) = await make()
        #expect(viewModel.sections == [.account, .preferences, .shortcuts, .categories, .merchants, .templates, .data, .layout, .macApp, .server])
        #expect(viewModel.sections.map { String(localized: $0.title) }
            == ["Account", "Preferences", "Keyboard Shortcuts", "Categories & income", "Merchants", "Templates", "Data", "Layout", "Mac app", "Server"])
        #expect(!SidebarItem.allCases.map(\.rawValue).contains("categories"))
    }

    @Test("Signed out, only Server can be used")
    func signedOut() async {
        let (viewModel, _, _) = await make(signedIn: false)
        #expect(viewModel.isLocked(.account))
        #expect(viewModel.isLocked(.categories))
        #expect(viewModel.isLocked(.preferences))
        #expect(!viewModel.isLocked(.server))
        #expect(!viewModel.isLocked(.macApp))
        #expect(viewModel.account == nil)
    }

    @Test("Builds the section models once per account")
    func sectionModels() async {
        let (viewModel, _, _) = await make()
        let account = viewModel.account
        #expect(account != nil)
        #expect(viewModel.account === account)
        #expect(viewModel.layout != nil)
        #expect(viewModel.preferences != nil)
        #expect(viewModel.preferences === viewModel.preferences)
        #expect(viewModel.categories != nil)
        let merchants = viewModel.merchants
        #expect(merchants != nil && viewModel.merchants === merchants)
        let templates = viewModel.templates
        #expect(templates != nil && viewModel.templates === templates)
        let data = viewModel.data
        #expect(data != nil && viewModel.data === data)
    }

    @Test("The selection follows the navigator")
    func selection() async {
        let (viewModel, _, _) = await make()
        viewModel.navigator.open(.server)
        #expect(viewModel.selection == .server)
        viewModel.selection = .layout
        #expect(viewModel.detailSection == .layout)
    }

    @Test("Layout's switch stores nav_collapsed, and a refusal puts it back")
    func layout() async throws {
        let (viewModel, api, _) = await make()
        let layout = try #require(viewModel.layout)
        await layout.load()
        #expect(!layout.startCollapsed)
        await layout.setStartCollapsed(true)
        #expect(layout.startCollapsed)
        #expect(api.with { $0.preferenceUpdates } == [PreferencesUpdate(navCollapsed: true)])

        api.with { $0.failures["updatePreferences"] = .network() }
        await layout.setStartCollapsed(false)
        #expect(layout.startCollapsed)
        #expect(layout.errorMessage != nil)
    }
}
