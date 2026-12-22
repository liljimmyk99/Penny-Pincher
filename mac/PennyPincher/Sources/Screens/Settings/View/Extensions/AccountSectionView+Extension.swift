import SwiftUI

extension AccountSectionView {
    /// The section appeared: loads the active sessions.
    func load() async {
        await viewModel.loadSessions()
    }

    /// Typing in the profile: clears its "Saved" or error message.
    func profileEdited() {
        viewModel.profileEdited()
    }

    /// Save: saves the display name and email.
    func saveProfile() {
        Task { await viewModel.saveProfile() }
    }

    /// Change password…: opens its sheet.
    func openChangePassword() {
        viewModel.openChangePassword()
    }

    /// Sign out: ends this Mac's session.
    func signOut() {
        viewModel.signOut()
    }

    /// Sign out on a session: ends that one.
    /// - Parameter id: The session.
    func revoke(_ id: String) {
        Task { await viewModel.revoke(id: id) }
    }

    /// Sign out all other sessions: asks for confirmation.
    func requestSignOutOthers() {
        viewModel.requestSignOutOthers()
    }

    /// Sign out in the dialog: ends every other session.
    func signOutOthers() {
        Task { await viewModel.signOutOthers() }
    }

    /// Retry on the failed state: loads the sessions again.
    func retrySessions() {
        Task { await viewModel.loadSessions() }
    }

    /// Closing the sessions error: clears it.
    func dismissSessionsError() {
        viewModel.dismissSessionsError()
    }
}
