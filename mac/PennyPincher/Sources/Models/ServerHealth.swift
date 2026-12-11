/// `GET /healthz`: whether the API is up and which version it runs.
struct ServerHealth: Equatable, Sendable {
    /// False when the API answers but its database doesn't (`degraded`).
    var isHealthy: Bool
    var version: String
}
