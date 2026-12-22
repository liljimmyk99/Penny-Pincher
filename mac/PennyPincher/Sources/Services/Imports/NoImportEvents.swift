/// An event source that ends at once, for previews and tests that don't stream.
struct NoImportEvents: ImportEventSource {
    /// Answers with a stream that is already finished.
    /// - Parameter importID: Ignored.
    /// - Returns: The empty stream.
    func events(importID: String) -> AsyncThrowingStream<ImportEvent, any Error> {
        AsyncThrowingStream { $0.finish() }
    }
}
