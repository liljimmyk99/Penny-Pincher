import Foundation
import Observation

/// The composition root: builds the services and the long-lived view models
/// from the Info.plist config (Config/*.xcconfig) and the server address saved
/// in Settings › Server. Changing that address signs out and builds them again.
@MainActor
@Observable
final class AppContainer {
    private(set) var setup: AppSetup
    private(set) var root: RootViewModel
    private(set) var settings: SettingsViewModel
    @ObservationIgnored let navigator: SettingsNavigator
    @ObservationIgnored let server: ServerSettingsViewModel
    /// Settings › Mac app, kept on this Mac; it outlives a server change.
    @ObservationIgnored let macApp: MacAppSettings
    @ObservationIgnored let macAppSettings: MacAppSettingsViewModel
    /// The menu bar quick add; it reads the signed-in account from `main` each time.
    @ObservationIgnored let quickAdd: QuickAddViewModel
    /// The menu bar item and popover; it reads the same target as quick add.
    @ObservationIgnored let menuBar: MenuBarViewModel
    @ObservationIgnored private var quickAddPanel: QuickAddPanel?
    @ObservationIgnored private var hotKey: GlobalHotKey?
    @ObservationIgnored private let info: [String: Any]
    @ObservationIgnored private let store: ServerURLStore

    /// Builds everything from the config. A bad config leaves `setup` misconfigured, with the setup
    /// screen as the root.
    /// - Parameters:
    ///   - info: The Info.plist values.
    ///   - store: The server address saved in Settings › Server, which wins over the build's.
    ///   - health: Checks whether a server answers.
    ///   - macApp: The settings kept on this Mac.
    init(info: [String: Any], store: ServerURLStore, health: HealthChecking,
         macApp: MacAppSettings = MacAppSettings()) {
        self.info = info
        self.store = store
        let navigator = SettingsNavigator()
        self.navigator = navigator
        let (setup, serverURL) = Self.makeSetup(info: store.info(merging: info), navigator: navigator)
        self.setup = setup
        server = ServerSettingsViewModel(serverURL: serverURL, health: health,
                                         appVersion: ServerSettingsViewModel.appVersion())
        self.macApp = macApp
        macAppSettings = MacAppSettingsViewModel(settings: macApp)
        quickAdd = QuickAddViewModel(target: { nil })
        menuBar = MenuBarViewModel(target: { nil })
        root = RootViewModel(setup: setup)
        settings = Self.makeSettings(setup: setup, navigator: navigator, server: server, macApp: macAppSettings)
        server.onChange = { [weak self] url in await self?.changeServer(to: url) }
        let target: @MainActor () -> QuickAddTarget? = { [weak self] in self?.menuBarTarget }
        quickAdd.target = target
        menuBar.target = target
    }

    /// The real app only: the quick add panel and the global shortcut that opens it.
    func startQuickAdd() {
        guard hotKey == nil else { return }
        let panel = QuickAddPanel(viewModel: quickAdd)
        quickAddPanel = panel
        menuBar.onAddEntry = { panel.show() }
        menuBar.start()
        let hotKey = GlobalHotKey { panel.show() }
        self.hotKey = hotKey
        macApp.onHotKeyChange = { shortcut in hotKey.register(shortcut) }
        hotKey.register(macApp.activeHotKey)
    }

    /// The main window's view model, once the app is configured. The menu bar uses it.
    var main: MainViewModel? {
        if case .ready(_, let main) = setup { main } else { nil }
    }

    /// The main window's quick add target; a save also refreshes the menu bar's totals.
    private var menuBarTarget: QuickAddTarget? {
        guard let target = main?.quickAddTarget else { return nil }
        return QuickAddTarget(accountID: target.accountID, api: target.api) { [weak self] in
            target.onSaved()
            Task { await self?.menuBar.refresh() }
        }
    }

    /// Unit tests run inside the app: they must not touch the Keychain.
    nonisolated static var isRunningTests: Bool {
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
    }

    /// The real app: username and password sign-in and the API at the configured server.
    /// - Parameter info: The Info.plist values; the app bundle's by default.
    /// - Returns: The container, with quick add and its shortcut started.
    static func live(info: [String: Any] = Bundle.main.infoDictionary ?? [:]) -> AppContainer {
        let container = AppContainer(info: info, store: ServerURLStore(), health: HealthChecker())
        container.startQuickAdd()
        return container
    }

    /// Settings › Server: sign out of the old server, keep the new address and start over.
    /// It waits for the session token to be forgotten before the address changes.
    /// - Parameter url: The new address, already checked by `AppConfig`'s rules.
    func changeServer(to url: URL) async {
        if case .ready(let session, _) = setup { await session.signOutAndWait() }
        store.save(url)
        let (setup, _) = Self.makeSetup(info: store.info(merging: info), navigator: navigator)
        self.setup = setup
        root = RootViewModel(setup: setup)
        settings = Self.makeSettings(setup: setup, navigator: navigator, server: server, macApp: macAppSettings)
    }

    /// Builds the Settings window's view model. With a bad config it has no session or API, so only
    /// the sections that work signed out are usable.
    /// - Parameters:
    ///   - setup: The result of `makeSetup`.
    ///   - navigator: Holds the selected section.
    ///   - server: The Server section, kept across server changes.
    ///   - macApp: The Mac app section, kept across server changes.
    /// - Returns: The view model.
    private static func makeSettings(setup: AppSetup, navigator: SettingsNavigator,
                                     server: ServerSettingsViewModel,
                                     macApp: MacAppSettingsViewModel) -> SettingsViewModel {
        switch setup {
        case .misconfigured:
            SettingsViewModel(session: nil, main: nil, api: nil, navigator: navigator, server: server, macApp: macApp)
        case .ready(let session, let main):
            SettingsViewModel(session: session, main: main, api: main.settingsAPI, navigator: navigator,
                              server: server, macApp: macApp)
        }
    }

    /// Builds the session, API client and main window for the configured server, and starts
    /// restoring the session. Any session error from the API or the import events goes to the
    /// session through a relay.
    /// - Parameters:
    ///   - info: The Info.plist values with the saved server address merged in.
    ///   - navigator: Holds the selected Settings section.
    /// - Returns: The setup and the server address, which is nil when the config is bad.
    private static func makeSetup(info: [String: Any], navigator: SettingsNavigator) -> (AppSetup, URL?) {
        switch AppConfig.load(from: info) {
        case .failure(let problem):
            return (.misconfigured(problem), nil)
        case .success(let config):
            let store = SessionTokenStore()
            let auth = APIAuthService(serverURL: config.serverURL, store: store)
            let relay = SessionErrorRelay()
            let api = APIClient(
                serverURL: config.serverURL,
                token: { store.token },
                onSessionError: { error in relay.send(error) }
            )
            let session = SessionService(auth: auth, api: api)
            relay.session = session
            session.start()
            let events = ImportEventStream(
                serverURL: config.serverURL,
                token: { store.token },
                onSessionError: { error in relay.send(error) }
            )
            let main = MainViewModel(session: session, api: api, adminURL: config.adminURL,
                                     importEvents: events, notifier: .live, navigator: navigator)
            return (.ready(session: session, main: main), config.serverURL)
        }
    }
}
