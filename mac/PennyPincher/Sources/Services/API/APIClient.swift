import Foundation
import OpenAPIRuntime
import OpenAPIURLSession

/// The one networking layer (mac/AGENTS.md): the client generated from
/// api/openapi.yaml by swift-openapi-generator, with the error and auth
/// middlewares (and `JSONNullMiddleware` for PATCH bodies that clear a field). Each call maps the generated types to the app's models.
struct APIClient: AccountAPI {
    let client: Client

    /// Creates a client for one server.
    /// - Parameters:
    ///   - serverURL: The server's address, without `/v1`.
    ///   - token: Returns the current session token, or nil when signed out. It is read on every
    ///     request.
    ///   - onSessionError: Called, on any thread, when the API refuses the session or asks for a
    ///     new password.
    ///   - transport: Sends the requests; tests pass a fake.
    init(
        serverURL: URL,
        token: @escaping AuthMiddleware.TokenProvider,
        onSessionError: @escaping @Sendable (APIError) -> Void,
        transport: any ClientTransport = URLSessionTransport()
    ) {
        client = Client(
            serverURL: serverURL,
            configuration: Configuration(dateTranscoder: FlexibleDateTranscoder()),
            transport: transport,
            middlewares: [ErrorMiddleware(), AuthMiddleware(token: token, onSessionError: onSessionError), JSONNullMiddleware()]
        )
    }

    /// Reads the signed-in account (`GET /v1/me`).
    /// - Returns: The account.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func me() async throws(APIError) -> Account {
        try await perform {
            Account(try await client.getMe().ok.body.json)
        }
    }

    /// Runs one generated call. A failed answer arrives as the `APIError` that
    /// `ErrorMiddleware` threw; a request that never got an answer is a network
    /// error; anything else (an undocumented success, a body that doesn't
    /// decode) is an unexpected response.
    /// - Parameter call: The generated call and its mapping to an app type.
    /// - Returns: What the call returned.
    /// - Throws: `APIError`, always; other errors are turned into one.
    func perform<T>(_ call: () async throws -> T) async throws(APIError) -> T {
        try await Self.perform(call)
    }

    /// The same as the instance method, for callers with their own generated client.
    /// - Parameter call: The generated call and its mapping to an app type.
    /// - Returns: What the call returned.
    /// - Throws: `APIError`, always; other errors are turned into one.
    static func perform<T>(_ call: () async throws -> T) async throws(APIError) -> T {
        do {
            return try await call()
        } catch let error as ClientError {
            if let api = error.underlyingError as? APIError { throw api }
            if error.response == nil { throw APIError.network() }
            throw APIError.unexpected(status: error.response?.status.code ?? 200)
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError.unexpected()
        }
    }
}
