import Foundation
import HTTPTypes
import OpenAPIRuntime

/// A transport that answers each request from a script and records what it was sent.
final class ScriptedTransport: ClientTransport, @unchecked Sendable {
    struct Reply {
        var status: Int
        var json: String?
        /// A binary answer (a file download) with its content type and headers.
        var file: Data?
        var contentType = "application/json"
        var headers: [String: String] = [:]
    }

    private let lock = NSLock()
    private var replies: [Reply]
    private var _requests: [HTTPRequest] = []
    private var _bodies: [Data?] = []

    /// Creates the transport.
    /// - Parameter replies: The answers, one per request in order; after the last it answers 500.
    init(_ replies: [Reply]) { self.replies = replies }

    var requests: [HTTPRequest] { lock.withLock { _requests } }
    /// Each request's body as sent, in order.
    var bodies: [Data?] { lock.withLock { _bodies } }

    /// Records the request and its body, then gives the next answer.
    /// - Parameters:
    ///   - request: The request to record.
    ///   - body: The body to record, up to 1 MiB.
    ///   - baseURL: Ignored.
    ///   - operationID: Ignored.
    /// - Returns: The scripted status, headers and body.
    /// - Throws: An error when the body can't be read or is too large.
    func send(_ request: HTTPRequest, body: HTTPBody?, baseURL: URL, operationID: String) async throws -> (HTTPResponse, HTTPBody?) {
        let sent: Data? = if let body { try await Data(collecting: body, upTo: 1 << 20) } else { nil }
        let reply: Reply = lock.withLock {
            _requests.append(request)
            _bodies.append(sent)
            return replies.isEmpty ? Reply(status: 500, json: nil) : replies.removeFirst()
        }
        var response = HTTPResponse(status: .init(code: reply.status))
        for (name, value) in reply.headers {
            if let field = HTTPField.Name(name) { response.headerFields[field] = value }
        }
        if let file = reply.file {
            response.headerFields[.contentType] = reply.contentType
            return (response, HTTPBody(file))
        }
        guard let json = reply.json else { return (response, nil) }
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }
}
