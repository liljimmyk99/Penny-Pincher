#if DEBUG
import Foundation

/// A scripted sign-in for SwiftUI previews only (never in a release build).
/// Signs in instantly, or fails with `failure`.
@MainActor
final class PreviewAuthService: AuthService {
    let hasStoredSession: Bool
    private let account: Account
    private let failure: APIError?

    /// Creates the scripted service.
    /// - Parameters:
    ///   - hasStoredSession: Whether a token from an earlier launch seems to be stored.
    ///   - account: The account every call answers with.
    ///   - failure: The error every call throws, or nil to succeed.
    init(hasStoredSession: Bool, account: Account, failure: APIError? = nil) {
        self.hasStoredSession = hasStoredSession
        self.account = account
        self.failure = failure
    }

    /// Answers with the scripted account, whatever is typed.
    /// - Parameters:
    ///   - username: Ignored.
    ///   - password: Ignored.
    /// - Returns: The account.
    /// - Throws: `failure`, when it is set.
    func signIn(username: String, password: String) async throws(APIError) -> Account {
        if let failure { throw failure }
        return account
    }

    /// Answers with the account, its password change no longer required.
    /// - Parameters:
    ///   - current: Ignored.
    ///   - new: Ignored.
    /// - Returns: The account.
    /// - Throws: `failure`, when it is set.
    func changePassword(current: String, new: String) async throws(APIError) -> Account {
        if let failure { throw failure }
        var changed = account
        changed.mustChangePassword = false
        return changed
    }

    /// Does nothing.
    func signOut() async {}
    /// Does nothing.
    func clearToken() {}
}
#endif
