import SwiftUI

extension MacAppSectionView {
    /// The section appeared: reads the launch at login status again.
    func refresh() {
        viewModel.refresh()
    }

    /// The app came forward: reads the launch at login status again, in case System Settings
    /// changed it.
    /// - Parameter _: Unused.
    func becameActive(_: Notification) {
        viewModel.refresh()
    }

    /// Open Login Items: opens System Settings there.
    func openLoginItems() {
        viewModel.openLoginItems()
    }

    /// The shortcut field was clicked: starts or stops recording.
    func toggleRecording() {
        viewModel.toggleRecording()
    }

    /// The section went away: stops recording.
    func stopRecording() {
        viewModel.stopRecording()
    }

    /// Clear: removes the shortcut.
    func clearShortcut() {
        viewModel.clearShortcut()
    }
}
