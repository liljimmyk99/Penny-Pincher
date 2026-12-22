import Foundation

/// The signed-in user, as the app shows them (`Me` in api/openapi.yaml).
struct Account: Equatable, Sendable {
    enum Role: String, Sendable { case admin, member }

    var id: String
    var username: String
    var email: String?
    var displayName: String?
    var role: Role
    /// An admin set or reset the password: the person must choose their own first.
    var mustChangePassword = false

    /// Their display name, else their username (web/src/shell/me.ts).
    var name: String {
        if let displayName = displayName?.trimmingCharacters(in: .whitespacesAndNewlines), !displayName.isEmpty {
            return displayName
        }
        if !username.isEmpty { return username }
        return String(localized: "account.fallbackName")
    }

    var isAdmin: Bool { role == .admin }

    /// The first letter or digit of `name`, for the avatar.
    var initial: String {
        name.first(where: { $0.isLetter || $0.isNumber }).map { String($0).uppercased() } ?? "?"
    }

    /// Creates an account from its parts, for tests, previews and the API mapping below.
    /// - Parameters:
    ///   - id: The user's id.
    ///   - username: The sign-in name.
    ///   - email: The email address, or nil when none is set.
    ///   - displayName: The display name, or nil when none is set; `name` then falls back to the
    ///     username.
    ///   - role: Admin or member.
    ///   - mustChangePassword: True when an admin set or reset the password, so the person must
    ///     choose their own first.
    init(id: String, username: String, email: String? = nil, displayName: String? = nil,
         role: Role, mustChangePassword: Bool = false) {
        self.id = id
        self.username = username
        self.email = email
        self.displayName = displayName
        self.role = role
        self.mustChangePassword = mustChangePassword
    }

    /// Maps the API's `Me`. Any role other than admin becomes a member.
    /// - Parameter me: The account as `/v1/me` or sign-in returned it.
    init(_ me: Components.Schemas.Me) {
        self.init(id: me.id, username: me.username, email: me.email, displayName: me.displayName,
                  role: me.role == .admin ? .admin : .member, mustChangePassword: me.mustChangePassword)
    }
}
