import Foundation
@testable import PennyPincher

/// Answers `/healthz` per server address; an address with no answer is unreachable.
final class FakeHealthChecker: HealthChecking, @unchecked Sendable {
    private let lock = NSLock()
    private var answers: [String: ServerHealth]
    private var _checked: [URL] = []

    /// Creates the fake.
    /// - Parameter answers: The answers by address, spelled as the URL's `absoluteString`.
    init(_ answers: [String: ServerHealth] = [:]) { self.answers = answers }

    var checked: [URL] { lock.withLock { _checked } }

    /// Changes one server's answer.
    /// - Parameters:
    ///   - url: The address.
    ///   - health: Its answer, or nil to make it unreachable.
    func set(_ url: String, _ health: ServerHealth?) {
        lock.withLock { answers[url] = health }
    }

    /// Records the address in `checked` and gives its answer.
    /// - Parameter serverURL: The server.
    /// - Returns: The scripted answer.
    /// - Throws: A network `APIError` when the address has none.
    func health(serverURL: URL) async throws(APIError) -> ServerHealth {
        let answer = lock.withLock { () -> ServerHealth? in
            _checked.append(serverURL)
            return answers[serverURL.absoluteString]
        }
        guard let answer else { throw APIError.network() }
        return answer
    }
}
