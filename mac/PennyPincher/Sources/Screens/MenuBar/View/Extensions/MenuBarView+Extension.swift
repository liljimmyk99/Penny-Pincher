import SwiftUI

extension MenuBarView {
    func appeared() async {
        await viewModel.refresh()
    }

    func addEntry() {
        dismiss()
        viewModel.addEntry()
    }

    func openApp() {
        dismiss()
        viewModel.activate()
        openWindow(id: "main")
    }

    func openAppSettings() {
        dismiss()
        viewModel.activate()
        openSettings()
    }

    func quit() {
        viewModel.quit()
    }
}
