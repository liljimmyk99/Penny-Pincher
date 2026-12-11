import SwiftUI

extension AccountSectionView {
    func load() async {
        await viewModel.loadSessions()
    }

    func profileEdited() {
        viewModel.profileEdited()
    }

    func saveProfile() {
        Task { await viewModel.saveProfile() }
    }

    func openChangePassword() {
        viewModel.openChangePassword()
    }

    func signOut() {
        viewModel.signOut()
    }

    func revoke(_ id: String) {
        Task { await viewModel.revoke(id: id) }
    }

    func requestSignOutOthers() {
        viewModel.requestSignOutOthers()
    }

    func signOutOthers() {
        Task { await viewModel.signOutOthers() }
    }

    func retrySessions() {
        Task { await viewModel.loadSessions() }
    }

    func dismissSessionsError() {
        viewModel.dismissSessionsError()
    }
}
