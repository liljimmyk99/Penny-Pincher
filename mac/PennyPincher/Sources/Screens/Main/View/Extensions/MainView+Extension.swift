import SwiftUI

extension MainView {
    func applyStartPreferences() async {
        await viewModel.applyStartPreferences()
    }

    func recordViewedMonth() async {
        await viewModel.recordViewedMonth()
    }

    /// Summary asked for a Settings section: bring the Settings window up.
    func showSettings() {
        openSettings()
    }

    func importTransactions() {
        viewModel.importTransactions()
    }

    func openExport() {
        viewModel.openExport()
    }

    func export() {
        Task { await viewModel.export() }
    }

    func closeExport() {
        viewModel.showsExport = false
    }

    func openAdminDashboard() {
        viewModel.openAdminDashboard()
    }

    func openChangePassword() {
        viewModel.openChangePassword()
    }

    func signOut() {
        viewModel.signOut()
    }

    func showImport() {
        viewModel.showImport()
    }

    func dismissImportBanner() {
        viewModel.dismissImportBanner()
    }

    @Sendable func resumeImport() async {
        await viewModel.resumeImport()
    }
}
