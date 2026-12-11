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
    @ObservationIgnored private let info: [String: Any]
    @ObservationIgnored private let store: ServerURLStore

    init(info: [String: Any], store: ServerURLStore, health: HealthChecking) {
        self.info = info
        self.store = store
        let navigator = SettingsNavigator()
        self.navigator = navigator
        let (setup, serverURL) = Self.makeSetup(info: store.info(merging: info), navigator: navigator)
        self.setup = setup
        server = ServerSettingsViewModel(serverURL: serverURL, health: health,
                                         appVersion: ServerSettingsViewModel.appVersion())
        root = RootViewModel(setup: setup)
        settings = Self.makeSettings(setup: setup, navigator: navigator, server: server)
        server.onChange = { [weak self] url in await self?.changeServer(to: url) }
    }

    /// The main window's view model, once the app is configured. The menu bar uses it.
    var main: MainViewModel? {
        if case .ready(_, let main) = setup { main } else { nil }
    }

    /// Unit tests run inside the app: they must not touch the Keychain.
    nonisolated static var isRunningTests: Bool {
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
    }

    /// The real app: username and password sign-in and the API at the configured server.
    static func live(info: [String: Any] = Bundle.main.infoDictionary ?? [:]) -> AppContainer {
        AppContainer(info: info, store: ServerURLStore(), health: HealthChecker())
    }

    /// Settings › Server: sign out of the old server, keep the new address and start over.
    func changeServer(to url: URL) async {
        if case .ready(let session, _) = setup { await session.signOutAndWait() }
        store.save(url)
        let (setup, _) = Self.makeSetup(info: store.info(merging: info), navigator: navigator)
        self.setup = setup
        root = RootViewModel(setup: setup)
        settings = Self.makeSettings(setup: setup, navigator: navigator, server: server)
    }

    private static func makeSettings(setup: AppSetup, navigator: SettingsNavigator,
                                     server: ServerSettingsViewModel) -> SettingsViewModel {
        switch setup {
        case .misconfigured:
            SettingsViewModel(session: nil, main: nil, api: nil, navigator: navigator, server: server)
        case .ready(let session, let main):
            SettingsViewModel(session: session, main: main, api: main.settingsAPI, navigator: navigator, server: server)
        }
    }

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
