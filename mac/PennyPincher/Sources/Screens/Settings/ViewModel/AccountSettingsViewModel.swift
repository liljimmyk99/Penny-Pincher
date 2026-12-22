import Foundation
import Observation

/// Settings › Account: profile, password, sign out, and active sessions.
@MainActor
@Observable
final class AccountSettingsViewModel {
    enum SessionsPhase: Equatable { case loading, loaded, failed(String) }

    @ObservationIgnored private let session: SessionService
    @ObservationIgnored private let api: SettingsAPI
    let accountID: String
    let username: String

    // Profile
    var displayName: String
    var email: String
    private var savedDisplayName: String
    private var savedEmail: String
    private(set) var isSavingProfile = false
    private(set) var profileError: String?
    private(set) var profileSaved = false

    // Sessions
    private(set) var sessions: [UserSession] = []
    private(set) var sessionsPhase = SessionsPhase.loading
    private(set) var sessionsError: String?
    private(set) var isRevoking = false
    var confirmsSignOutOthers = false

    // Password
    private(set) var passwordChanger: ChangePasswordViewModel?
    var showsChangePassword: Bool {
        get { passwordChanger != nil }
        set { if !newValue { passwordChanger = nil } }
    }

    /// Fills the profile from the signed-in account; the sessions load with `loadSessions()`.
    /// - Parameters:
    ///   - session: The sign-in state; signs out and takes over a saved profile.
    ///   - api: Saves the profile and reads and ends sessions.
    init(session: SessionService, api: SettingsAPI) {
        self.session = session
        self.api = api
        let account = session.account
        accountID = account?.id ?? ""
        username = account?.username ?? ""
        let name = account?.displayName ?? ""
        let mail = account?.email ?? ""
        savedDisplayName = name
        savedEmail = mail
        displayName = name
        email = mail
    }

    // MARK: Profile

    /// Only the fields that changed; a field emptied is cleared (`null`).
    var profileChanges: AccountChanges {
        var changes = AccountChanges()
        let name = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let mail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        if name != savedDisplayName { changes.displayName = .some(name.isEmpty ? nil : name) }
        if mail != savedEmail { changes.email = .some(mail.isEmpty ? nil : mail) }
        return changes
    }

    var canSaveProfile: Bool { !profileChanges.isEmpty && !isSavingProfile }

    /// Saves the changed profile fields and shows the new name app-wide. A failure keeps what was
    /// typed.
    func saveProfile() async {
        let changes = profileChanges
        guard !changes.isEmpty, !isSavingProfile else { return }
        isSavingProfile = true
        profileError = nil
        profileSaved = false
        defer { isSavingProfile = false }
        do throws(APIError) {
            let account = try await api.updateMe(changes)
            savedDisplayName = account.displayName ?? ""
            savedEmail = account.email ?? ""
            displayName = savedDisplayName
            email = savedEmail
            profileSaved = true
            session.updateAccount(account)
        } catch {
            profileError = error.message
        }
    }

    /// Clears the "Saved" and error messages once a field is edited.
    func profileEdited() {
        profileSaved = false
        profileError = nil
    }

    // MARK: Sessions

    /// Loads the active sessions. A failure replaces the list only when there is none yet.
    func loadSessions() async {
        if sessions.isEmpty { sessionsPhase = .loading }
        do throws(APIError) {
            sessions = try await api.sessions()
            sessionsPhase = .loaded
        } catch {
            if sessions.isEmpty { sessionsPhase = .failed(error.message) } else { sessionsError = error.message }
        }
    }

    var sessionRows: [SessionRow] {
        sessions.map { item in
            let title = switch item.client {
            case .web: String(localized: "settings.sessions.client.web")
            case .mac: String(localized: "settings.sessions.client.mac")
            case .unknown: String(localized: "settings.sessions.client.unknown")
            }
            return SessionRow(id: item.id, title: title, signedIn: Self.format(item.createdAt),
                              ends: Self.format(item.endsAt), lastUsed: Self.format(item.lastUsedAt),
                              isCurrent: item.isCurrent)
        }
    }

    var otherSessionCount: Int { sessions.filter { !$0.isCurrent }.count }
    var hasOtherSessions: Bool { otherSessionCount > 0 }

    var signOutOthersMessage: String {
        String(localized: "settings.sessions.signOutOthers.message \(otherSessionCount)")
    }

    /// Signing out this Mac's own session is the same as Sign out.
    /// - Parameter id: The session; an unknown one does nothing.
    func revoke(id: String) async {
        guard let target = sessions.first(where: { $0.id == id }) else { return }
        if target.isCurrent {
            signOut()
            return
        }
        isRevoking = true
        sessionsError = nil
        defer { isRevoking = false }
        do throws(APIError) {
            try await api.revokeSession(id: id)
            sessions.removeAll { $0.id == id }
        } catch {
            sessionsError = error.message
        }
    }

    /// Opens the confirmation, if there are other sessions.
    func requestSignOutOthers() {
        guard hasOtherSessions else { return }
        confirmsSignOutOthers = true
    }

    /// Ends every session but this Mac's.
    func signOutOthers() async {
        isRevoking = true
        sessionsError = nil
        defer { isRevoking = false }
        do throws(APIError) {
            _ = try await api.revokeOtherSessions()
            sessions.removeAll { !$0.isCurrent }
        } catch {
            sessionsError = error.message
        }
    }

    /// Closes the sessions error.
    func dismissSessionsError() {
        sessionsError = nil
    }

    // MARK: Password and sign out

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

    /// A session's time, in the person's formats.
    /// - Parameter date: The time.
    /// - Returns: The date and time as text.
    private static func format(_ date: Date) -> String {
        Formats.current.dateTime(date)
    }
}
