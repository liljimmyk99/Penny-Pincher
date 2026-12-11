import SwiftUI

extension SettingsView {
    func appeared() async {
        await viewModel.appeared()
    }

    func checkServer() {
        Task { await viewModel.server.check() }
    }
}
