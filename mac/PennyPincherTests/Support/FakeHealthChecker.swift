import Foundation
@testable import PennyPincher

/// Answers `/healthz` per server address; an address with no answer is unreachable.
final class FakeHealthChecker: HealthChecking, @unchecked Sendable {
    private let lock = NSLock()
    private var answers: [String: ServerHealth]
    private var _checked: [URL] = []

    init(_ answers: [String: ServerHealth] = [:]) { self.answers = answers }

    var checked: [URL] { lock.withLock { _checked } }

    func set(_ url: String, _ health: ServerHealth?) {
        lock.withLock { answers[url] = health }
    }

    func health(serverURL: URL) async throws(APIError) -> ServerHealth {
        let answer = lock.withLock { () -> ServerHealth? in
            _checked.append(serverURL)
            return answers[serverURL.absoluteString]
        }
        guard let answer else { throw APIError.network() }
        return answer
    }
}
