import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings: Account")
struct AccountSettingsViewModelTests {
    let api = FakeLedgerAPI()

    /// The Account section for the signed-in member, on the suite's API.
    /// - Returns: The view model, its session and the fake behind it.
    private func make() async -> (AccountSettingsViewModel, SessionService, FakeAuth) {
        let (session, auth) = await makeSession(.member)
        return (AccountSettingsViewModel(session: session, api: api), session, auth)
    }

    /// A session signed in at a fixed time, ending 30 days later.
    /// - Parameters:
    ///   - id: Its id.
    ///   - current: Whether it is this Mac's.
    ///   - client: What it signed in from.
    /// - Returns: The session.
    private static func session(_ id: String, current: Bool = false,
                                client: UserSession.Client = .unknown) -> UserSession {
        let date = Date(timeIntervalSince1970: 1_790_000_000)
        return UserSession(id: id, createdAt: date, endsAt: date.addingTimeInterval(30 * 86_400), lastUsedAt: date, isCurrent: current, client: client)
    }

    @Test("Starts from the account and sends only the fields that changed")
    func onlyChanges() async {
        let (viewModel, session, _) = await make()
        #expect(viewModel.displayName == "Test Member")
        #expect(viewModel.email == "member@example.test")
        #expect(!viewModel.canSaveProfile)

        viewModel.displayName = "  Pat Example "
        #expect(viewModel.profileChanges == AccountChanges(displayName: .some("Pat Example")))
        await viewModel.saveProfile()
        #expect(api.with { $0.accountChanges } == [AccountChanges(displayName: .some("Pat Example"))])
        #expect(viewModel.profileSaved)
        #expect(!viewModel.canSaveProfile)
        #expect(session.account?.displayName == "Pat Example", "the sidebar footer follows")
    }

    @Test("An emptied field is cleared")
    func clears() async {
        let (viewModel, _, _) = await make()
        viewModel.email = "   "
        #expect(viewModel.profileChanges == AccountChanges(email: .some(nil)))
    }

    @Test("A refused change shows the server's message and keeps the typing")
    func refused() async {
        let (viewModel, _, _) = await make()
        api.with { $0.failures["updateMe"] = APIError(code: "invalid_request", status: 400, message: "email: must be an email address") }
        viewModel.email = "not-an-email"
        await viewModel.saveProfile()
        #expect(viewModel.profileError == "email: must be an email address")
        #expect(viewModel.email == "not-an-email")
        viewModel.profileEdited()
        #expect(viewModel.profileError == nil)
    }

    @Test("Names each session by the client that signed in")
    func sessions() async {
        api.with { $0.sessions = [Self.session("a", current: true, client: .mac), Self.session("b", client: .web), Self.session("c")] }
        let (viewModel, _, _) = await make()
        #expect(viewModel.sessionsPhase == .loading)
        await viewModel.loadSessions()
        #expect(viewModel.sessionsPhase == .loaded)
        #expect(viewModel.sessionRows.map(\.title) == ["Mac app", "Web", "Session"])
        #expect(viewModel.otherSessionCount == 2)
        #expect(viewModel.signOutOthersMessage == "2 other sessions will be signed out. This Mac stays signed in.")
    }

    @Test("Signs out one session, or this Mac when it is the current one")
    func revokeOne() async {
        api.with { $0.sessions = [Self.session("a", current: true), Self.session("b")] }
        let (viewModel, session, _) = await make()
        await viewModel.loadSessions()

        await viewModel.revoke(id: "b")
        #expect(api.calls.contains("revokeSession:b"))
        #expect(viewModel.sessionRows.map(\.id) == ["a"])
        #expect(!viewModel.hasOtherSessions)

        await viewModel.revoke(id: "a")
        #expect(!api.calls.contains("revokeSession:a"), "this Mac signs out through the session")
        guard case .signedOut = session.phase else { Issue.record("still signed in"); return }
    }

    @Test("Signs out every other session after confirming")
    func revokeOthers() async {
        api.with { $0.sessions = [Self.session("a", current: true), Self.session("b"), Self.session("c")] }
        let (viewModel, _, _) = await make()
        await viewModel.loadSessions()
        viewModel.requestSignOutOthers()
        #expect(viewModel.confirmsSignOutOthers)
        await viewModel.signOutOthers()
        #expect(api.calls.contains("revokeOtherSessions"))
        #expect(viewModel.sessionRows.map(\.id) == ["a"])
    }

    @Test("A failed load shows an error with Retry")
    func loadFailed() async {
        api.with { $0.failures["sessions"] = .network() }
        let (viewModel, _, _) = await make()
        await viewModel.loadSessions()
        guard case .failed = viewModel.sessionsPhase else { Issue.record("not failed"); return }
        api.with { $0.failures = [:]; $0.sessions = [Self.session("a", current: true)] }
        await viewModel.loadSessions()
        #expect(viewModel.sessionsPhase == .loaded)
    }

    @Test("Change password opens the sheet")
    func changePassword() async {
        let (viewModel, _, _) = await make()
        viewModel.openChangePassword()
        #expect(viewModel.showsChangePassword)
        viewModel.showsChangePassword = false
        #expect(viewModel.passwordChanger == nil)
    }
}
