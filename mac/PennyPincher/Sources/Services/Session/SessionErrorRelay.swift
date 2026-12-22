/// Carries a session error from the API middleware (any thread) to the
/// session on the main actor. Holds the session weakly.
final class SessionErrorRelay: Sendable {
    nonisolated(unsafe) private weak var _session: SessionService?

    @MainActor var session: SessionService? {
        get { _session }
        set { _session = newValue }
    }

    /// Hands the error to `SessionService.end(_:)` on the main actor. Returns at once.
    /// - Parameter error: The refused session or required password change.
    nonisolated func send(_ error: APIError) {
        Task { @MainActor in self.session?.end(error) }
    }
}
