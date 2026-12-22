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

    /// A session on fake auth and account services, taken to one of its starting points.
    /// - Parameters:
    ///   - start: Where the session should be. Every case but `.restoring` is started.
    ///   - answer: What the fake `/v1/me` returns.
    ///   - failure: The error sign-in and password calls fail with, or nil to let them succeed.
    /// - Returns: The session. It reaches its state asynchronously.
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

    /// The main window for a signed-in account.
    /// - Parameter account: Who is signed in.
    /// - Returns: The view model, on made-up ledger data.
    static func main(_ account: Account = member) -> MainViewModel {
        mainViewModel(session(.signedIn, answer: .account(account)))
    }

    /// The root view, started in one of the session's states.
    /// - Parameters:
    ///   - start: Where the session should be.
    ///   - answer: What the fake `/v1/me` returns.
    /// - Returns: A configured root view model.
    static func root(_ start: Start, answer: PreviewAccountAPI.Answer = .account(member)) -> RootViewModel {
        let session = session(start, answer: answer)
        return RootViewModel(setup: .ready(session: session, main: mainViewModel(session)))
    }

    /// The setup screen for a build without a server address.
    /// - Returns: A root view model with the `PP_SERVER_URL` problem.
    static func misconfiguredRoot() -> RootViewModel {
        RootViewModel(setup: .misconfigured(.missing("PP_SERVER_URL")))
    }

    /// A sign-in form, optionally reached through a sign-out with a notice
    /// (the API answering `session_expired`).
    /// - Parameters:
    ///   - code: The error code the API signs the person out with, or nil for a plain signed-out
    ///     form.
    ///   - failure: The error signing in fails with. Ignored when `code` is given.
    /// - Returns: The sign-in view model.
    static func signIn(signedOutBy code: String? = nil, failure: APIError? = nil) -> SignInViewModel {
        let session: SessionService
        if let code {
            session = Self.session(.signedIn, answer: .failure(APIError(code: code, status: 401, message: "")))
        } else {
            session = Self.session(.signedOut, failure: failure)
        }
        return SignInViewModel(session: session)
    }

    /// The change-password form.
    /// - Parameters:
    ///   - mode: Forced by an admin's password, or opened by the person.
    ///   - failure: The error saving fails with, or nil to let it succeed.
    /// - Returns: The view model, for a signed-in session.
    static func changePassword(_ mode: ChangePasswordMode, failure: APIError? = nil) -> ChangePasswordViewModel {
        ChangePasswordViewModel(session: session(.signedIn, failure: failure), mode: mode)
    }

    /// Settings › Categories & income.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model, on a fixed day.
    static func categories(failing: Bool = false) -> CategoriesViewModel {
        CategoriesViewModel(api: PreviewLedgerAPI(failing: failing), today: "2026-10-14")
    }

    /// The Add entries screen, in October 2026.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model, on a fixed day.
    static func addEntries(failing: Bool = false) -> AddEntriesViewModel {
        AddEntriesViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"),
                            today: { "2026-10-14" })
    }

    /// The Transactions screen, in October 2026.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model.
    static func transactions(failing: Bool = false) -> TransactionsViewModel {
        TransactionsViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"))
    }

    /// The Summary screen, in October 2026.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model, on a fixed day.
    static func summary(failing: Bool = false) -> SummaryViewModel {
        SummaryViewModel(api: PreviewLedgerAPI(failing: failing), month: MonthSelection(month: "2026-10"),
                         defaults: defaults, today: { "2026-10-15" })
    }

    /// The Yearly screen, in 2026.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model, on a fixed day.
    static func yearly(failing: Bool = false) -> YearlyViewModel {
        YearlyViewModel(api: PreviewLedgerAPI(failing: failing), today: "2026-10-15")
    }

    /// The Trends screen, in one of its two views.
    /// - Parameters:
    ///   - mode: Custom trends or By category.
    ///   - failing: True makes every API call fail.
    ///   - empty: True returns no saved trends.
    ///   - trendID: The saved trend to open on (`PreviewLedgerAPI`'s tr0…tr5), or nil for the
    ///     default.
    /// - Returns: The view model, on a fixed day.
    static func trends(_ mode: TrendsMode = .custom, failing: Bool = false, empty: Bool = false,
                       selecting trendID: String? = nil) -> TrendsViewModel {
        let viewModel = TrendsViewModel(api: PreviewLedgerAPI(failing: failing, emptyTrends: empty), defaults: defaults,
                                        today: { "2026-10-15" })
        viewModel.mode = mode
        viewModel.custom.selectedID = trendID
        return viewModel
    }

    /// The New Trend sheet, or the edit sheet for a saved trend.
    /// - Parameters:
    ///   - editing: The trend to edit, or nil for a new one.
    ///   - change: Fills in the form before it shows.
    /// - Returns: The view model, with three categories and one merchant to choose from.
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

    /// The Search screen, loading its first page.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model.
    static func search(failing: Bool = false) -> SearchViewModel {
        let viewModel = SearchViewModel(api: PreviewLedgerAPI(failing: failing))
        Task { await viewModel.load() }
        return viewModel
    }

    enum ImportState { case upload, review, running, finished }

    /// The Import screen at one of its stages.
    /// - Parameters:
    ///   - state: The stage to show. `.review` "uploads" a made-up file; the last two set the
    ///     tracker directly.
    ///   - failing: True makes every API call fail.
    /// - Returns: The view model. It reaches the stage asynchronously.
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

    /// The Templates screen, for October 2026.
    /// - Parameter failing: True makes every API call fail.
    /// - Returns: The view model.
    static func templates(failing: Bool = false) -> TemplatesViewModel {
        TemplatesViewModel(api: PreviewLedgerAPI(failing: failing), month: "2026-10")
    }

    static let serverURL = URL(string: "https://spend.example.com")!

    /// Settings › Server, with its connection check started.
    /// - Parameter reachable: Whether the fake server answers.
    /// - Returns: The view model.
    static func server(reachable: Bool = true) -> ServerSettingsViewModel {
        let server = ServerSettingsViewModel(serverURL: serverURL, health: PreviewHealthChecker(reachable: reachable),
                                             appVersion: "0.1.0 (1)")
        Task { await server.check() }
        return server
    }

    /// The whole Settings window, opened at a section.
    /// - Parameters:
    ///   - section: The section to select.
    ///   - signedIn: False shows the "Sign in to change settings" state.
    ///   - reachable: Whether the fake server answers; false shows the offline banner.
    ///   - failing: True makes every API call fail.
    ///   - empty: True returns empty lists.
    /// - Returns: The view model.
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
    /// - Returns: The Merchants view model. The sheet opens once the list has loaded.
    static func merging() -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: PreviewLedgerAPI(), accountID: member.id)
        Task {
            await viewModel.load()
            viewModel.selection = ["m-Corner Market", "m-corner mkt"]
            viewModel.beginMerge()
        }
        return viewModel
    }

    /// The edit sheet of a merchant.
    /// - Returns: The Merchants view model. The sheet opens once the list has loaded.
    static func editingMerchant() -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: PreviewLedgerAPI(), accountID: member.id)
        Task {
            await viewModel.load()
            viewModel.beginEdit("m-Corner Market")
        }
        return viewModel
    }

    /// The delete confirmation for an unused merchant with a saved trend.
    /// - Returns: The Merchants view model. The dialog opens once the list has loaded.
    static func deletingMerchant() -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: PreviewLedgerAPI(), accountID: member.id)
        Task {
            await viewModel.load()
            viewModel.requestDelete("m-Old Gym")
        }
        return viewModel
    }

    /// Settings › Mac app, kept apart from the app's own `UserDefaults`.
    /// - Parameters:
    ///   - loginItem: What macOS reports for launch at login.
    ///   - quickAdd: Whether menu bar quick add is on.
    ///   - shortcut: The recorded shortcut, or nil for none.
    /// - Returns: The view model, with these values written to the previews' own defaults.
    static func macAppSettings(loginItem: LoginItemStatus = .disabled, quickAdd: Bool = true,
                               shortcut: KeyShortcut? = KeyShortcut(keyCode: 49, modifiers: [.control, .option], key: "Space"))
        -> MacAppSettingsViewModel {
        let settings = MacAppSettings(defaults: UserDefaults(suiteName: "penny-pincher-previews-mac") ?? .standard,
                                      loginItem: PreviewLoginItem(status: loginItem))
        settings.quickAddEnabled = quickAdd
        settings.shortcut = shortcut
        return MacAppSettingsViewModel(settings: settings)
    }

    /// The whole Settings window, opened at Mac app.
    /// - Parameters:
    ///   - loginItem: What macOS reports for launch at login.
    ///   - signedIn: False shows the window signed out, where this section still works.
    /// - Returns: The view model.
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

    /// The quick add form.
    /// - Parameter state: Ready to use, signed out, or with every API call failing.
    /// - Returns: The view model, on a fixed day.
    static func quickAdd(_ state: QuickAddState = .form) -> QuickAddViewModel {
        let api = PreviewLedgerAPI(failing: state == .offline)
        let target = QuickAddTarget(accountID: member.id, api: api, onSaved: {})
        let viewModel = QuickAddViewModel(target: { state == .signedOut ? nil : target }, today: { "2026-10-14" })
        Task { await viewModel.appeared() }
        return viewModel
    }

    /// The menu bar popover, with its totals loading.
    /// - Parameter state: Ready to use, signed out, or with every API call failing.
    /// - Returns: The view model, on a fixed day.
    static func menuBar(_ state: QuickAddState = .form) -> MenuBarViewModel {
        let target = QuickAddTarget(accountID: member.id, api: PreviewLedgerAPI(failing: state == .offline), onSaved: {})
        let viewModel = MenuBarViewModel(target: { state == .signedOut ? nil : target }, today: { "2026-10-14" })
        Task { await viewModel.refresh() }
        return viewModel
    }

    /// Settings › Account, signed in.
    /// - Parameter failing: True makes the sessions list fail.
    /// - Returns: The view model.
    static func accountSettings(failing: Bool = false) -> AccountSettingsViewModel {
        AccountSettingsViewModel(session: session(.signedIn), api: PreviewLedgerAPI(failing: failing))
    }

    /// The main window's view model on made-up ledger data. It opens no URLs.
    /// - Parameter session: The session it shows.
    /// - Returns: The view model.
    private static func mainViewModel(_ session: SessionService) -> MainViewModel {
        MainViewModel(session: session, api: PreviewLedgerAPI(), adminURL: adminURL, defaults: defaults,
                      openURL: { _ in })
    }
}
#endif
