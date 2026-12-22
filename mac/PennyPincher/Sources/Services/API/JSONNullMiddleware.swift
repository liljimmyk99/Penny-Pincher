import Foundation
import HTTPTypes
import OpenAPIRuntime

/// The generated client leaves nil fields out of a body, but a `PATCH` clears a
/// nullable field only with an explicit `null` (api/openapi.yaml, Partial
/// updates). Callers put `JSONNullMiddleware.marker` in a field to clear, and
/// this turns it into `null` on the way out. Only JSON object bodies of the
/// listed operations are rewritten.
struct JSONNullMiddleware: ClientMiddleware {
    /// Not a value anyone can type: it starts with a NUL character.
    static let marker = "\u{0}null\u{0}"
    static let operations: Set<String> = ["updateMe", "updatePreferences", "updateCategory", "updateSavedTrend"]
    private static let maxBody = 64 * 1024

    /// Rewrites the body of the listed operations, corrects `Content-Length`, and sends the request
    /// on. Other requests pass through unchanged.
    /// - Parameters:
    ///   - request: The request to send.
    ///   - body: Its body, if any.
    ///   - baseURL: The server's address.
    ///   - operationID: The OpenAPI operation, looked up in `operations`.
    ///   - next: Sends the request on.
    /// - Returns: The response and its body.
    /// - Throws: Whatever `next` throws, or an error when the body is over 64 KB.
    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        guard Self.operations.contains(operationID), let body else { return try await next(request, body, baseURL) }
        let data = Self.rewrite(try await Data(collecting: body, upTo: Self.maxBody))
        // The runtime already set Content-Length for the original body; `null` is shorter.
        var request = request
        if request.headerFields[.contentLength] != nil { request.headerFields[.contentLength] = String(data.count) }
        return try await next(request, HTTPBody(data), baseURL)
    }

    /// Replaces every top-level `marker` value with `null`.
    /// - Parameter data: A JSON body.
    /// - Returns: The rewritten body, or `data` unchanged when it isn't an object or holds no
    ///   marker.
    static func rewrite(_ data: Data) -> Data {
        guard var object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return data }
        var changed = false
        for (key, value) in object where (value as? String) == marker {
            object[key] = NSNull()
            changed = true
        }
        guard changed, let out = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]) else { return data }
        return out
    }
}
