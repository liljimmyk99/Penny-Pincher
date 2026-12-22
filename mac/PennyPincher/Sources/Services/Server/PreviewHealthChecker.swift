import Foundation
#if DEBUG
/// Answers `/healthz` for SwiftUI previews only.
struct PreviewHealthChecker: HealthChecking {
    var reachable = true

    /// Answers as a healthy server, or as one that can't be reached.
    /// - Parameter serverURL: Ignored.
    /// - Returns: The made-up health.
    /// - Throws: A network `APIError` when `reachable` is false.
    func health(serverURL: URL) async throws(APIError) -> ServerHealth {
        guard reachable else { throw APIError.network() }
        return ServerHealth(isHealthy: true, version: "0.1.0+preview")
    }
}
#endif
