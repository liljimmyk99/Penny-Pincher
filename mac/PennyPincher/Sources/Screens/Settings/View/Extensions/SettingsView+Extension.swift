import SwiftUI

extension SettingsView {
    /// The window opened: checks the server.
    func appeared() async {
        await viewModel.appeared()
    }

    /// Retry on the offline banner: checks the server again.
    func checkServer() {
        Task { await viewModel.server.check() }
    }
}
