/// What the session needs from the API. A protocol so the session and view
/// models can be tested without a server.
protocol AccountAPI: Sendable {
    /// The signed-in account. It also answers while a password change is required.
    /// - Returns: The account.
    /// - Throws: `APIError`, with `unauthenticated` or `session_expired` when the session is over.
    func me() async throws(APIError) -> Account
}
