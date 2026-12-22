import Foundation

/// Live progress for a running import. A protocol so the tracker can be tested
/// without a server.
protocol ImportEventSource: Sendable {
    /// Yields events until `finished`, or throws/ends when the connection drops.
    /// - Parameter importID: The import to follow.
    /// - Returns: The stream. Dropping it closes the connection.
    func events(importID: String) -> AsyncThrowingStream<ImportEvent, any Error>
}

/// Reads the SSE stream with `URLSession.bytes(for:)`: `EventSource`-style
/// clients can't send the bearer token (mac/AGENTS.md, Import).
struct ImportEventStream: ImportEventSource {
    let serverURL: URL
    let token: AuthMiddleware.TokenProvider
    let onSessionError: @Sendable (APIError) -> Void
    var session: URLSession = .shared

    /// Opens the connection when the stream is made and closes it when the stream ends or is
    /// dropped. It doesn't reconnect.
    /// - Parameter importID: The import to follow.
    /// - Returns: The stream; it throws `APIError` for a refused request, or the connection's or
    ///   decoder's error.
    func events(importID: String) -> AsyncThrowingStream<ImportEvent, any Error> {
        AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    try await run(importID: importID, continuation: continuation)
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    /// Reads the response byte by byte and yields its events, until `finished` or the end of the
    /// connection.
    /// - Parameters:
    ///   - importID: The import to follow.
    ///   - continuation: Where the events go.
    /// - Throws: `APIError` for a refused request, or the connection's or decoder's error.
    private func run(importID: String, continuation: AsyncThrowingStream<ImportEvent, any Error>.Continuation) async throws {
        let (bytes, response) = try await open(importID: importID)
        var parser = SSEParser()
        var chunk: [UInt8] = []
        /// Parses the bytes read since the last call and yields the events in them.
        /// - Returns: True once `finished` was yielded.
        /// - Throws: `DecodingError` when an event can't be read.
        func flush() throws -> Bool {
            for message in parser.feed(chunk) {
                guard let event = try ImportEvent.decode(message) else { continue }
                continuation.yield(event)
                if case .finished = event { return true }
            }
            chunk.removeAll(keepingCapacity: true)
            return false
        }
        _ = response
        for try await byte in bytes {
            chunk.append(byte)
            // A line break ends a unit worth parsing; this keeps latency low.
            if byte == 0x0A, try flush() { return }
        }
        _ = try flush()
    }

    /// Opens the event stream with the session's token. A refused session is also reported to
    /// `onSessionError`.
    /// - Parameter importID: The import to follow.
    /// - Returns: The response's bytes, and its headers.
    /// - Throws: `APIError` for any status but 200, or the connection's error.
    private func open(importID: String) async throws -> (URLSession.AsyncBytes, HTTPURLResponse) {
        var request = URLRequest(url: serverURL.appending(path: "v1/imports/\(importID)/events"))
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.timeoutInterval = 60 * 60
        if let token = token() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.unexpected() }
        guard http.statusCode == 200 else {
            var body = Data()
            for try await byte in bytes { body.append(byte); if body.count > 64 * 1024 { break } }
            let error = APIError.decode(body, status: http.statusCode)
            if error.isSessionError || error.isPasswordChangeRequired { onSessionError(error) }
            throw error
        }
        return (bytes, http)
    }
}
