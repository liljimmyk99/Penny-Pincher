import Foundation
@testable import PennyPincher

/// A scripted `AuthService`: tests set what each call returns and read what was called.
@MainActor
final class FakeAuth: AuthService {
    var hasStoredSession = false
    var signInResult: Result<Account, APIError> = .success(.member)
    var changeResult: Result<Account, APIError> = .success(.member)
    private(set) var calls: [String] = []

    /// Records the call and answers with `signInResult`.
    /// - Parameters:
    ///   - username: Recorded in `calls`.
    ///   - password: Ignored.
    /// - Returns: The scripted account.
    /// - Throws: The scripted error.
    func signIn(username: String, password: String) async throws(APIError) -> Account {
        calls.append("signIn:\(username)")
        return try signInResult.get()
    }

    /// Records the call and answers with `changeResult`.
    /// - Parameters:
    ///   - current: Recorded in `calls`.
    ///   - new: Recorded in `calls`.
    /// - Returns: The scripted account.
    /// - Throws: The scripted error.
    func changePassword(current: String, new: String) async throws(APIError) -> Account {
        calls.append("change:\(current)>\(new)")
        return try changeResult.get()
    }

    /// Records the call only.
    func signOut() async {
        calls.append("signOut")
    }

    /// Records the call only; `hasStoredSession` stays as it is.
    func clearToken() {
        calls.append("clearToken")
    }
}
