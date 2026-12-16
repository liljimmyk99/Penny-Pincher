import Foundation
#if DEBUG
/// Settings answers for SwiftUI previews only.
extension PreviewLedgerAPI {
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account {
        if failing { throw APIError.network() }
        var account = Account(id: "preview-member", username: "alex", email: "alex@example.com",
                              displayName: "Alex Example", role: .member)
        if let name = changes.displayName { account.displayName = name }
        if let email = changes.email { account.email = email }
        return account
    }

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

    func revokeSession(id: String) async throws(APIError) {}

    func revokeOtherSessions() async throws(APIError) -> Int { 2 }

    func preferences() async throws(APIError) -> Preferences {
        if failing { throw APIError.network() }
        return .defaults
    }

    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences {
        Preferences.defaults.applying(update)
    }
}
#endif
