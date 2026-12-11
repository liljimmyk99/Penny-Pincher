import Foundation
#if DEBUG
/// Answers `/healthz` for SwiftUI previews only.
struct PreviewHealthChecker: HealthChecking {
    var reachable = true

    func health(serverURL: URL) async throws(APIError) -> ServerHealth {
        guard reachable else { throw APIError.network() }
        return ServerHealth(isHealthy: true, version: "0.1.0+preview")
    }
}
#endif
