import Foundation
import Observation

/// The app-wide auth state every screen reads (web/src/auth/session.ts, plus
/// the `/v1/me` load the web app does in its shell).
@MainActor
@Observable
final class SessionService {
    enum Phase: Equatable {
        /// Before `start()` has looked for a stored token.
        case restoring
        case signedOut(SessionNotice?)
        /// A token is stored; asking the API who it belongs to.
        case loadingAccount
        /// An admin set or reset the password: only Change password is allowed.
        case passwordChangeRequired
        case signedIn(Account)
        /// A token is stored but the API couldn't be reached. Retry or sign out.
        case accountUnavailable(message: String)
    }

    private(set) var phase: Phase = .restoring
    let auth: AuthService
    private let api: AccountAPI
    /// Bumped on every phase change that matters, so a stale `/v1/me` answer is dropped.
    private var generation = 0

    /// Starts in `restoring`; call `start()` to look for a stored token.
    /// - Parameters:
    ///   - auth: Signs in and out and keeps the token.
    ///   - api: Reads the account.
    init(auth: AuthService, api: AccountAPI) {
        self.auth = auth
        self.api = api
    }

    /// Looks for a token from an earlier launch. Call once.
    func start() {
        guard case .restoring = phase else { return }
        if auth.hasStoredSession {
            load()
        } else {
            phase = .signedOut(nil)
        }
    }

    var account: Account? {
        if case .signedIn(let account) = phase { account } else { nil }
    }

    /// Signs in; the phase follows. Throws the API's error for the form to show.
    /// - Parameters:
    ///   - username: The sign-in name.
    ///   - password: The password, passed on and not kept.
    /// - Throws: `APIError`, with `invalid_credentials` or `rate_limited`, or a network error. The
    ///   phase stays signed out.
    func signIn(username: String, password: String) async throws(APIError) {
        clearNotice()
        let account = try await auth.signIn(username: username, password: password)
        accept(account)
    }

    /// Changes the password (forced or from the account menu). The stored token
    /// is replaced; the phase becomes signed in.
    /// - Parameters:
    ///   - current: The password now.
    ///   - new: The password to change to.
    /// - Throws: `APIError`, with `invalid_credentials` for a wrong current password. The phase
    ///   stays as it was.
    func changePassword(current: String, new: String) async throws(APIError) {
        let account = try await auth.changePassword(current: current, new: new)
        accept(account)
    }

    /// Signs out at once. The token is forgotten and the server told in the background.
    func signOut() {
        generation += 1
        phase = .signedOut(nil)
        let auth = auth
        Task { await auth.signOut() }
    }

    /// Signs out and waits until the token is forgotten and the server told
    /// (best effort): used before switching to another server.
    func signOutAndWait() async {
        generation += 1
        phase = .signedOut(nil)
        await auth.signOut()
    }

    /// Settings › Account saved a new display name or email.
    /// Ignored unless the same person is still signed in.
    /// - Parameter account: The account the server returned.
    func updateAccount(_ account: Account) {
        guard case .signedIn(let current) = phase, current.id == account.id else { return }
        phase = .signedIn(account)
    }

    /// The API refused this session. Several requests can fail at once; the
    /// first one decides.
    /// - Parameter error: The API's error. One that isn't about the session changes nothing.
    func end(_ error: APIError) {
        switch phase {
        case .restoring, .signedOut: return
        case .loadingAccount, .passwordChangeRequired, .signedIn, .accountUnavailable: break
        }
        generation += 1
        if error.isPasswordChangeRequired {
            phase = .passwordChangeRequired
        } else if error.isSessionError {
            phase = .signedOut(.expired)
            auth.clearToken()
        }
    }

    /// Drops the sign-out notice when the person starts another attempt.
    func clearNotice() {
        if case .signedOut(.some) = phase { phase = .signedOut(nil) }
    }

    /// Asks for the account again after it couldn't be reached.
    func retryAccount() {
        if case .accountUnavailable = phase { load() }
    }

    /// Moves to signed in, or to Change password when that is required. Any older `/v1/me` answer
    /// is dropped.
    /// - Parameter account: The account just signed in or loaded.
    private func accept(_ account: Account) {
        generation += 1
        phase = account.mustChangePassword ? .passwordChangeRequired : .signedIn(account)
    }

    /// Asks the API who the stored token belongs to. The phase follows the answer: the account, a
    /// session error, or `accountUnavailable`.
    private func load() {
        generation += 1
        let current = generation
        phase = .loadingAccount
        Task {
            do throws(APIError) {
                let account = try await api.me()
                guard current == generation, case .loadingAccount = phase else { return }
                accept(account)
            } catch {
                // Session errors may already have gone through end() (from the middleware).
                guard current == generation, case .loadingAccount = phase else { return }
                if error.isSessionError || error.isPasswordChangeRequired {
                    end(error)
                } else {
                    phase = .accountUnavailable(message: error.message)
                }
            }
        }
    }
}
