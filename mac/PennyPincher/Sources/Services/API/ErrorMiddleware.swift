import Foundation
import HTTPTypes
import OpenAPIRuntime

/// Turns every `4xx`/`5xx` answer into a thrown `APIError` (with the server's
/// `code`, `message` and `details`), so `APIClient` only maps successes. It runs
/// outside `AuthMiddleware`, so that one reads a refused session before this throws.
struct ErrorMiddleware: ClientMiddleware {
    private static let maxErrorBody = 64 * 1024

    /// Sends the request and throws when the answer is an error status.
    /// - Parameters:
    ///   - request: The request to send.
    ///   - body: Its body, if any.
    ///   - baseURL: The server's address.
    ///   - operationID: Unused.
    ///   - next: Sends the request on.
    /// - Returns: The response, when its status is below 400.
    /// - Throws: `APIError` for a 4xx or 5xx, or whatever `next` throws.
    func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let (response, responseBody) = try await next(request, body, baseURL)
        let status = response.status.code
        guard status >= 400 else { return (response, responseBody) }
        let data: Data? = if let responseBody {
            try? await Data(collecting: responseBody, upTo: Self.maxErrorBody)
        } else {
            nil
        }
        throw APIError.decode(data, status: status)
    }
}
