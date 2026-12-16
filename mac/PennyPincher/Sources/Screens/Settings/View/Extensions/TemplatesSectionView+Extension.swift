import SwiftUI

extension TemplatesSectionView {
    func load() async {
        await viewModel.load()
    }

    func retry() {
        Task { await viewModel.load() }
    }

    /// The Templates screen is in the main window: show it there.
    func openEditor() {
        viewModel.openEditor()
        openWindow(id: "main")
    }

    func setDefault(_ id: String) {
        Task { await viewModel.setDefault(id) }
    }

    func rename(_ id: String) {
        viewModel.beginRename(id)
    }

    func renameEdited() {
        viewModel.renameEdited()
    }

    func commitRename() {
        Task { await viewModel.commitRename() }
    }

    func cancelRename() {
        viewModel.cancelRename()
    }

    func duplicate(_ id: String) {
        Task { await viewModel.duplicate(id) }
    }

    func delete(_ id: String) {
        Task { await viewModel.delete(id) }
    }

    func undoDelete() {
        Task { await viewModel.undoDelete() }
    }

    func dismissDeleted() {
        viewModel.dismissDeleted()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
