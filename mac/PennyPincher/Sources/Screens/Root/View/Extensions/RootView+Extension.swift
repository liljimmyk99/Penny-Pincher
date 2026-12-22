import Foundation

extension RootView {
    /// Retry when the account couldn't be loaded: asks for it again.
    func retry() {
        viewModel.retryAccount()
    }

    /// Sign out when the account couldn't be loaded: ends the session.
    func signOut() {
        viewModel.signOut()
    }
}
