import SwiftUI

extension MainView {
    /// The window appeared or the account changed: opens the screen and sidebar the preferences ask
    /// for.
    func applyStartPreferences() async {
        await viewModel.applyStartPreferences()
    }

    /// The month on screen changed: saves it as the last viewed one once it has stayed open.
    func recordViewedMonth() async {
        await viewModel.recordViewedMonth()
    }

    /// Summary asked for a Settings section: bring the Settings window up.
    func showSettings() {
        openSettings()
    }

    /// Export data in the account menu: opens the export sheet.
    func openExport() {
        viewModel.openExport()
    }

    /// Export in the sheet: fetches the file and asks where to save it.
    func export() {
        Task { await viewModel.export() }
    }

    /// Cancel in the export sheet: closes it.
    func closeExport() {
        viewModel.showsExport = false
    }

    /// Admin dashboard in the account menu: opens it in the browser.
    func openAdminDashboard() {
        viewModel.openAdminDashboard()
    }

    /// Change password in the account menu: opens its sheet.
    func openChangePassword() {
        viewModel.openChangePassword()
    }

    /// Sign out in the account menu: ends the session.
    func signOut() {
        viewModel.signOut()
    }

    /// View or Try again on the import banner: shows the Import screen.
    func showImport() {
        viewModel.showImport()
    }

    /// Closing the import banner: hides it.
    func dismissImportBanner() {
        viewModel.dismissImportBanner()
    }

    /// The window appeared: picks up an import that is already running.
    @Sendable func resumeImport() async {
        await viewModel.resumeImport()
    }

    /// A template picked in the ⇧⌘T dialog: applies it to the shown month.
    /// - Parameter id: The template.
    func applyTemplate(_ id: String) {
        Task { await viewModel.applyTemplate(id) }
    }
}
