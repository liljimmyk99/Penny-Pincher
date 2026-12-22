import Foundation
import OpenAPIRuntime
import OpenAPIURLSession

/// The three auth calls, off the main actor.
private struct AuthCalls: Sendable {
    let client: Client

    /// Signs in as the Mac app (`POST /v1/auth/login`).
    /// - Parameters:
    ///   - username: The sign-in name.
    ///   - password: The password, not kept.
    /// - Returns: The new session token and its user.
    /// - Throws: `APIError`, with `invalid_credentials` or `rate_limited` when it is refused.
    func login(username: String, password: String) async throws(APIError) -> Components.Schemas.LoginResult {
        try await APIClient.perform {
            try await client.login(body: .json(.init(username: username, password: password, client: .mac))).ok.body.json
        }
    }

    /// Changes the signed-in user's password (`POST /v1/auth/password`).
    /// - Parameters:
    ///   - current: The password now.
    ///   - new: The password to change to.
    /// - Returns: The new session token and its user.
    /// - Throws: `APIError`, with `invalid_credentials` when the current password is wrong.
    func changePassword(current: String, new: String) async throws(APIError) -> Components.Schemas.LoginResult {
        try await APIClient.perform {
            try await client.changePassword(body: .json(.init(currentPassword: current, newPassword: new))).ok.body.json
        }
    }

    /// Ends the session on the server. A failure is ignored: the token is already forgotten here.
    func logout() async {
        _ = try? await APIClient.perform { _ = try await client.logout().noContent }
    }
}

/// Sign-in, password change and sign-out through the generated client
/// (web/src/auth/api.ts). It has its own client with no session reporting:
/// a wrong password (`401 invalid_credentials`) must not sign anyone out.
@MainActor
final class APIAuthService: AuthService {
    private let serverURL: URL
    private let transport: any ClientTransport
    private let calls: AuthCalls
    private let store: SessionTokenStore

    /// Creates the service with its own API client.
    /// - Parameters:
    ///   - serverURL: The server's address, without `/v1`.
    ///   - store: Holds the session token.
    ///   - transport: Sends the requests; tests pass a fake.
    init(serverURL: URL, store: SessionTokenStore, transport: any ClientTransport = URLSessionTransport()) {
        self.serverURL = serverURL
        self.transport = transport
        self.store = store
        calls = AuthCalls(client: Self.makeClient(serverURL: serverURL, transport: transport) { [store] in store.token })
    }

    /// Builds a generated client whose session errors go to the caller only.
    /// - Parameters:
    ///   - serverURL: The server's address.
    ///   - transport: Sends the requests.
    ///   - token: Returns the token to send, or nil.
    /// - Returns: The client.
    private static func makeClient(
        serverURL: URL, transport: any ClientTransport, token: @escaping AuthMiddleware.TokenProvider
    ) -> Client {
        Client(
            serverURL: serverURL,
            configuration: Configuration(dateTranscoder: FlexibleDateTranscoder()),
            transport: transport,
            middlewares: [ErrorMiddleware(), AuthMiddleware(token: token, onSessionError: { _ in })]
        )
    }

    var hasStoredSession: Bool { store.token != nil }

    /// Signs in and stores the new token.
    /// - Parameters:
    ///   - username: The sign-in name.
    ///   - password: The password, not kept.
    /// - Returns: The account.
    /// - Throws: `APIError`, with `invalid_credentials` or `rate_limited` when it is refused; no
    ///   token is stored then.
    func signIn(username: String, password: String) async throws(APIError) -> Account {
        accept(try await calls.login(username: username, password: password))
    }

    /// Changes the password and stores the token that replaces the old one.
    /// - Parameters:
    ///   - current: The password now.
    ///   - new: The password to change to.
    /// - Returns: The account.
    /// - Throws: `APIError`, with `invalid_credentials` for a wrong current password; the stored
    ///   token stays.
    func changePassword(current: String, new: String) async throws(APIError) -> Account {
        accept(try await calls.changePassword(current: current, new: new))
    }

    /// Forgets the token at once, then revokes it on the server. Does nothing when no token is
    /// stored.
    func signOut() async {
        // Forget the token first, so quitting mid-request can't leave it behind;
        // the revoke call carries the old one.
        guard let old = store.token else { return }
        store.clear()
        await AuthCalls(client: Self.makeClient(serverURL: serverURL, transport: transport) { old }).logout()
    }

    /// Forgets the token without a network call.
    func clearToken() {
        store.clear()
    }

    /// Stores a new session's token.
    /// - Parameter result: What sign-in or a password change returned.
    /// - Returns: The account, with the result's own `mustChangePassword`.
    private func accept(_ result: Components.Schemas.LoginResult) -> Account {
        store.save(result.token)
        var account = Account(result.user)
        account.mustChangePassword = result.mustChangePassword
        return account
    }
}
