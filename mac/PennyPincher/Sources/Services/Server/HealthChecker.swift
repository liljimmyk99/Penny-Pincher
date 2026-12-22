import Foundation
import OpenAPIRuntime
import OpenAPIURLSession

/// Reads `GET /healthz` (no auth) from any server, so Settings › Server can
/// test an address before switching to it. A protocol so view models can be
/// tested without a server.
protocol HealthChecking: Sendable {
    /// Asks a server how it is.
    /// - Parameter serverURL: The server's address, without `/healthz`.
    /// - Returns: Whether it is healthy, and its version.
    /// - Throws: `APIError` when it can't be reached or doesn't answer like this app's API.
    func health(serverURL: URL) async throws(APIError) -> ServerHealth
}

/// The real check, through the generated client. A `503` still carries the
/// version (the database is down, the API is up).
struct HealthChecker: HealthChecking {
    var transport: any ClientTransport = URLSessionTransport()

    /// Reads `/healthz` without a token.
    /// - Parameter serverURL: The server's address.
    /// - Returns: Whether it is healthy (false on a `503`), and its version.
    /// - Throws: `APIError` when it can't be reached or answers anything else.
    func health(serverURL: URL) async throws(APIError) -> ServerHealth {
        let client = Client(serverURL: serverURL, transport: transport)
        return try await APIClient.perform {
            switch try await client.getHealth() {
            case .ok(let ok):
                return ServerHealth(try ok.body.json)
            case .serviceUnavailable(let down):
                return ServerHealth(try down.body.json)
            case .undocumented(let status, _):
                throw APIError.unexpected(status: status)
            }
        }
    }
}

extension ServerHealth {
    /// Maps the health answer.
    /// - Parameter schema: The API's health.
    init(_ schema: Components.Schemas.Health) {
        self.init(isHealthy: schema.status == .ok, version: schema.version)
    }
}
