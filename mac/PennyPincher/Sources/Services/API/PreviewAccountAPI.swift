#if DEBUG
/// Answers `/v1/me` for SwiftUI previews only (never in a release build).
struct PreviewAccountAPI: AccountAPI {
    enum Answer: Sendable {
        case account(Account)
        case failure(APIError)
        /// Never answers, so the window stays on "Loading your account…".
        case never
    }

    let answer: Answer

    /// Answers as scripted. `.never` waits for as long as the preview runs.
    /// - Returns: The scripted account.
    /// - Throws: The scripted `APIError`.
    func me() async throws(APIError) -> Account {
        switch answer {
        case .account(let account):
            return account
        case .failure(let error):
            throw error
        case .never:
            while true { try? await Task.sleep(for: .seconds(3600)) }
        }
    }
}
#endif
