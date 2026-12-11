import SwiftUI

extension MacAppSectionView {
    func refresh() {
        viewModel.refresh()
    }

    func becameActive(_: Notification) {
        viewModel.refresh()
    }

    func openLoginItems() {
        viewModel.openLoginItems()
    }

    func toggleRecording() {
        viewModel.toggleRecording()
    }

    func stopRecording() {
        viewModel.stopRecording()
    }

    func clearShortcut() {
        viewModel.clearShortcut()
    }
}
