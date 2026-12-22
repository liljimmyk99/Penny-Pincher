import SwiftUI

extension TemplatesSectionView {
    /// The section appeared: loads the templates.
    func load() async {
        await viewModel.load()
    }

    /// Retry on the failed state: loads the templates again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// The Templates screen is in the main window: show it there.
    func openEditor() {
        viewModel.openEditor()
        openWindow(id: "main")
    }

    /// Set default on a row: makes that template the default.
    /// - Parameter id: The template.
    func setDefault(_ id: String) {
        Task { await viewModel.setDefault(id) }
    }

    /// Rename on a row: opens the rename field.
    /// - Parameter id: The template.
    func rename(_ id: String) {
        viewModel.beginRename(id)
    }

    /// Typing in the rename field: clears its error.
    func renameEdited() {
        viewModel.renameEdited()
    }

    /// Save in the rename field: saves the new name.
    func commitRename() {
        Task { await viewModel.commitRename() }
    }

    /// Cancel in the rename field: keeps the old name.
    func cancelRename() {
        viewModel.cancelRename()
    }

    /// Duplicate on a row: copies the template.
    /// - Parameter id: The template.
    func duplicate(_ id: String) {
        Task { await viewModel.duplicate(id) }
    }

    /// Delete on a row: deletes the template at once and offers Undo.
    /// - Parameter id: The template.
    func delete(_ id: String) {
        Task { await viewModel.delete(id) }
    }

    /// Undo on the banner: brings the deleted template back.
    func undoDelete() {
        Task { await viewModel.undoDelete() }
    }

    /// Closing the banner: drops the Undo offer.
    func dismissDeleted() {
        viewModel.dismissDeleted()
    }

    /// Closing a message: clears the error and the confirmation.
    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
