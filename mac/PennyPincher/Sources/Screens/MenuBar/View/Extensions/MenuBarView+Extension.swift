import SwiftUI

extension MenuBarView {
    /// The popover opened: reloads the month's totals.
    func appeared() async {
        await viewModel.refresh()
    }

    /// Add entry…: closes the popover and opens quick add.
    func addEntry() {
        dismiss()
        viewModel.addEntry()
    }

    /// Open Penny Pincher: closes the popover and brings the main window forward.
    func openApp() {
        dismiss()
        viewModel.activate()
        openWindow(id: "main")
    }

    /// Settings…: closes the popover and opens the Settings window.
    func openAppSettings() {
        dismiss()
        viewModel.activate()
        openSettings()
    }

    /// Quit Penny Pincher: quits the app.
    func quit() {
        viewModel.quit()
    }
}
