import Foundation

extension RootView {
    func retry() {
        viewModel.retryAccount()
    }

    func signOut() {
        viewModel.signOut()
    }
}
