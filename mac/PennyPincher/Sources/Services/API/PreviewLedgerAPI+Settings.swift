import Foundation
#if DEBUG
/// Settings answers for SwiftUI previews only.
extension PreviewLedgerAPI {
    /// Answers with the made-up member and the changes applied.
    /// - Parameter changes: The fields to set or clear.
    /// - Returns: The changed account.
    /// - Throws: A network `APIError` when `failing` is set.
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account {
        if failing { throw APIError.network() }
        var account = Account(id: "preview-member", username: "alex", email: "alex@example.com",
                              displayName: "Alex Example", role: .member)
        if let name = changes.displayName { account.displayName = name }
        if let email = changes.email { account.email = email }
        return account
    }

    /// Three made-up sessions: this Mac, a browser and an unknown client.
    /// - Returns: The sessions, newest first.
    /// - Throws: A network `APIError` when `failing` is set.
    func sessions() async throws(APIError) -> [UserSession] {
        if failing { throw APIError.network() }
        let now = Date(timeIntervalSince1970: 1_791_000_000)
        return [0, 3, 12].enumerated().map { index, daysAgo in
            let created = now.addingTimeInterval(-Double(daysAgo) * 86_400)
            return UserSession(id: "session-\(index)", createdAt: created, endsAt: created.addingTimeInterval(30 * 86_400),
                               lastUsedAt: now.addingTimeInterval(-Double(index) * 3_600), isCurrent: index == 0,
                               client: [.mac, .web, .unknown][index])
        }
    }

    /// Accepts the sign-out and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func revokeSession(id: String) async throws(APIError) {}

    /// Answers as if two sessions were signed out.
    /// - Returns: Two.
    /// - Throws: Never; the protocol requires the declaration.
    func revokeOtherSessions() async throws(APIError) -> Int { 2 }

    /// The default preferences.
    /// - Returns: The preferences.
    /// - Throws: A network `APIError` when `failing` is set.
    func preferences() async throws(APIError) -> Preferences {
        if failing { throw APIError.network() }
        return .defaults
    }

    /// Answers with the defaults and the change applied.
    /// - Parameter update: The preferences to set.
    /// - Returns: The changed preferences.
    /// - Throws: Never; the protocol requires the declaration.
    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences {
        Preferences.defaults.applying(update)
    }
}
#endif
