import Foundation
@testable import PennyPincher

extension Account {
    static let member = Account(id: "u1", username: "member", email: "member@example.test", displayName: "Test Member", role: .member)
    static let admin = Account(id: "u2", username: "admin", email: "admin@example.test", displayName: nil, role: .admin)
}

extension APIError {
    /// An error as the API would send it.
    /// - Parameters:
    ///   - code: Its code.
    ///   - status: Its HTTP status.
    /// - Returns: The error, with a fixed message.
    static func code(_ code: String, status: Int) -> APIError {
        APIError(code: code, status: status, message: "test")
    }
}

/// Creates an empty UserDefaults suite under a new name, so tests don't share settings.
/// - Returns: The suite. Nothing removes it afterwards.
func makeTestDefaults() -> UserDefaults {
    let name = "penny-pincher-tests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: name)!
    defaults.removePersistentDomain(forName: name)
    return defaults
}

/// A signed-in session for view model tests.
/// - Parameter account: Who is signed in.
/// - Returns: The session, already signed in, and the fake behind it.
@MainActor
func makeSession(_ account: Account = .member) async -> (SessionService, FakeAuth) {
    let auth = FakeAuth()
    auth.hasStoredSession = true
    let session = SessionService(auth: auth, api: FakeAccountAPI(.success(account)))
    session.start()
    await settle()
    return (session, auth)
}
