#if DEBUG
import Foundation

/// Ready-made view models for SwiftUI previews (never in a release build).
/// Generic made-up data only (AGENTS.md §9).
@MainActor
enum PreviewData {
    static let member = Account(id: "preview-member", username: "alex", email: "alex@example.com", displayName: "Alex Example", role: .member)
    static let admin = Account(id: "preview-admin", username: "sam", email: "sam@example.com", displayName: "Sam Example", role: .admin)
    static let adminURL = URL(string: "https://spend.example.com/admin")!

    /// Previews keep their own preferences, apart from the app's.
    static var defaults: UserDefaults { UserDefaults(suiteName: "penny-pincher-previews") ?? .standard }

    enum Start { case restoring, signedOut, signedIn, passwordChange }

    static func session(
        _ start: Start,
        answer: PreviewAccountAPI.Answer = .account(member),
        failure: APIError? = nil
    ) -> SessionService {
        let auth = PreviewAuthService(hasStoredSession: start != .signedOut, account: member, failure: failure)
        let session = SessionService(auth: auth, api: PreviewAccountAPI(answer: answer))
        if start != .restoring { session.start() }
        return session
    }

    static func main(_ account: Account = member) -> MainViewModel {
        mainViewModel(session(.signedIn, answer: .account(account)))
    }

    static func root(_ start: Start, answer: PreviewAccountAPI.Answer = .account(member)) -> RootViewModel {
        let session = session(start, answer: answer)
        return RootViewModel(setup: .ready(session: session, main: mainViewModel(session)))
    }

    static func misconfiguredRoot() -> RootViewModel {
        RootViewModel(setup: .misconfigured(.missing("PP_SERVER_URL")))
    }

    /// A sign-in form, optionally reached through a sign-out with a notice
    /// (the API answering `session_expired`).
    static func signIn(signedOutBy code: String? = nil, failure: APIError? = nil) -> SignInViewModel {
        let session: SessionService
        if let code {
            session = Self.session(.signedIn, answer: .failure(APIError(code: code, status: 401, message: "")))
        } else {
            session = Self.session(.signedOut, failure: failure)
        }
        return SignInViewModel(session: session)
    }

    static func changePassword(_ mode: ChangePasswordMode, failure: APIError? = nil) -> ChangePasswordViewModel {
        ChangePasswordViewModel(session: session(.signedIn, failure: failure), mode: mode)
    }

    static func categories(failing: Bool = false) -> CategoriesViewModel {
        CategoriesViewModel(api: PreviewLedgerAPI(failing: failing), today: "2026-10-14")
    }

    static func addEntries(failing: Bool = false) -> AddEntriesViewModel {
        AddEntriesViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"),
                            today: { "2026-10-14" })
    }

    static func transactions(failing: Bool = false) -> TransactionsViewModel {
        TransactionsViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"))
    }

    static func summary(failing: Bool = false) -> SummaryViewModel {
        SummaryViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"),
                         defaults: defaults, today: { "2026-10-15" })
    }

    static func yearly(failing: Bool = false) -> YearlyViewModel {
        YearlyViewModel(api: PreviewLedgerAPI(failing: failing), today: "2026-10-15")
    }

    /// `selecting` opens on that saved trend (`PreviewLedgerAPI`'s tr0…tr5).
    static func trends(_ mode: TrendsMode = .custom, failing: Bool = false, empty: Bool = false,
                       selecting trendID: String? = nil) -> TrendsViewModel {
        let viewModel = TrendsViewModel(api: PreviewLedgerAPI(failing: failing, emptyTrends: empty), defaults: defaults,
                                        today: { "2026-10-15" })
        viewModel.mode = mode
        viewModel.custom.selectedID = trendID
        return viewModel
    }

    static func newTrend(editing: SavedTrend? = nil,
                         _ change: (NewTrendViewModel) -> Void = { _ in }) -> NewTrendViewModel {
        let categories = ["Food", "Transportation", "Other"].enumerated().map { index, name in
            ExpenseCategory(id: "c\(index)", name: name, color: nil, isSaving: false, isProtected: name == "Other",
                            sortOrder: index)
        }
        let viewModel = NewTrendViewModel(categories: categories, merchants: [Merchant(id: "m1", name: "Corner Market")],
                                          api: PreviewLedgerAPI(), today: "2026-10-15", editing: editing,
                                          onSaved: { _ in })
        change(viewModel)
        return viewModel
    }

    static func search(failing: Bool = false) -> SearchViewModel {
        let viewModel = SearchViewModel(api: PreviewLedgerAPI(failing: failing))
        Task { await viewModel.load() }
        return viewModel
    }

    enum ImportState { case upload, review, running, finished }

    static func importer(_ state: ImportState = .upload, failing: Bool = false) -> ImportViewModel {
        let api = PreviewLedgerAPI(failing: failing)
        let tracker = ImportTracker(api: api, source: NoImportEvents())
        let viewModel = ImportViewModel(api: api, tracker: tracker)
        Task {
            switch state {
            case .upload: await viewModel.load()
            case .review: await viewModel.upload(url: URL(filePath: "/tmp/past-years.xlsx"))
            case .running: tracker.preview(running: PreviewImports.running)
            case .finished: tracker.preview(finished: PreviewImports.completed)
            }
        }
        return viewModel
    }

    static func templates(failing: Bool = false) -> TemplatesViewModel {
        TemplatesViewModel(api: PreviewLedgerAPI(failing: failing), month: "2026-10")
    }

    static let serverURL = URL(string: "https://spend.example.com")!

    static func server(reachable: Bool = true) -> ServerSettingsViewModel {
        let server = ServerSettingsViewModel(serverURL: serverURL, health: PreviewHealthChecker(reachable: reachable),
                                             appVersion: "0.1.0 (1)")
        Task { await server.check() }
        return server
    }

    static func settings(_ section: SettingsSection = .account, signedIn: Bool = true, reachable: Bool = true,
                         failing: Bool = false, empty: Bool = false) -> SettingsViewModel {
        let session = session(signedIn ? .signedIn : .signedOut)
        let api = PreviewLedgerAPI(failing: failing, emptyLists: empty)
        let main = MainViewModel(session: session, api: api, adminURL: adminURL,
                                 defaults: defaults, openURL: { _ in })
        let navigator = SettingsNavigator()
        navigator.section = section
        return SettingsViewModel(session: session, main: main, api: api,
                                 navigator: navigator, server: server(reachable: reachable))
    }

    /// The merge sheet with two spellings selected.
    static func merging() -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: PreviewLedgerAPI(), accountID: member.id)
        Task {
            await viewModel.load()
            viewModel.selection = ["m3", "m4"]
            viewModel.beginMerge()
        }
        return viewModel
    }

    /// The delete confirmation for an unused merchant with a saved trend.
    static func deletingMerchant() -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: PreviewLedgerAPI(), accountID: member.id)
        Task {
            await viewModel.load()
            viewModel.requestDelete("m6")
        }
        return viewModel
    }

    /// Settings › Mac app, kept apart from the app's own `UserDefaults`.
    static func macAppSettings(loginItem: LoginItemStatus = .disabled, quickAdd: Bool = true,
                               shortcut: KeyShortcut? = KeyShortcut(keyCode: 49, modifiers: [.control, .option], key: "Space"))
        -> MacAppSettingsViewModel {
        let settings = MacAppSettings(defaults: UserDefaults(suiteName: "penny-pincher-previews-mac") ?? .standard,
                                      loginItem: PreviewLoginItem(status: loginItem))
        settings.quickAddEnabled = quickAdd
        settings.shortcut = shortcut
        return MacAppSettingsViewModel(settings: settings)
    }

    static func macAppSettingsWindow(loginItem: LoginItemStatus = .disabled, signedIn: Bool = true) -> SettingsViewModel {
        let session = session(signedIn ? .signedIn : .signedOut)
        let main = MainViewModel(session: session, api: PreviewLedgerAPI(), adminURL: adminURL,
                                 defaults: defaults, openURL: { _ in })
        let navigator = SettingsNavigator()
        navigator.section = .macApp
        return SettingsViewModel(session: session, main: main, api: PreviewLedgerAPI(), navigator: navigator,
                                 server: server(), macApp: macAppSettings(loginItem: loginItem))
    }

    enum QuickAddState { case form, signedOut, offline }

    static func quickAdd(_ state: QuickAddState = .form) -> QuickAddViewModel {
        let api = PreviewLedgerAPI(failing: state == .offline)
        let target = QuickAddTarget(accountID: member.id, api: api, onSaved: {})
        let viewModel = QuickAddViewModel(target: { state == .signedOut ? nil : target }, today: { "2026-10-14" })
        Task { await viewModel.appeared() }
        return viewModel
    }

    static func menuBar(_ state: QuickAddState = .form) -> MenuBarViewModel {
        let target = QuickAddTarget(accountID: member.id, api: PreviewLedgerAPI(failing: state == .offline), onSaved: {})
        let viewModel = MenuBarViewModel(target: { state == .signedOut ? nil : target }, today: { "2026-10-14" })
        Task { await viewModel.refresh() }
        return viewModel
    }

    static func accountSettings(failing: Bool = false) -> AccountSettingsViewModel {
        AccountSettingsViewModel(session: session(.signedIn), api: PreviewLedgerAPI(failing: failing))
    }

    private static func mainViewModel(_ session: SessionService) -> MainViewModel {
        MainViewModel(session: session, api: PreviewLedgerAPI(), adminURL: adminURL, defaults: defaults,
                      openURL: { _ in })
    }
}
#endif
