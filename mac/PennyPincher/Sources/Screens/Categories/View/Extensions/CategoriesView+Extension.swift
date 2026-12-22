import SwiftUI

extension CategoriesView {
    /// The section appeared: loads both lists.
    func load() async {
        await viewModel.load()
    }

    /// Retry on the failed state: loads both lists again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// Rename on a category: opens the rename field and focuses it.
    /// - Parameter id: The category.
    func renameCategory(_ id: String) {
        viewModel.beginRename(.category, id)
        renameFocused = true
    }

    /// Rename on an income source: opens the rename field and focuses it.
    /// - Parameter id: The source.
    func renameSource(_ id: String) {
        viewModel.beginRename(.source, id)
        renameFocused = true
    }

    /// Return in the rename field: saves the new name.
    func commitRename() {
        Task { await viewModel.commitRename() }
    }

    /// Esc in the rename field: keeps the old name.
    func cancelRename() {
        viewModel.cancelRename()
    }

    /// Delete on a category: asks for confirmation.
    /// - Parameter id: The category.
    func deleteCategory(_ id: String) {
        viewModel.requestDelete(.category, id)
    }

    /// Delete on an income source: asks for confirmation.
    /// - Parameter id: The source.
    func deleteSource(_ id: String) {
        viewModel.requestDelete(.source, id)
    }

    /// Delete in the dialog: deletes what it asked about. The request is read first, because the
    /// dialog clears it as it closes.
    func confirmDelete() {
        let request = viewModel.pendingDelete
        Task { await viewModel.confirmDelete(request) }
    }

    /// Cancel in the dialog: deletes nothing.
    func cancelDelete() {
        viewModel.pendingDelete = nil
    }

    var deleteDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.pendingDelete != nil }, set: { if !$0 { viewModel.pendingDelete = nil } })
    }

    /// Undo on the banner: brings the deleted category back.
    func undoDelete() {
        Task { await viewModel.undoDelete() }
    }

    /// Closing the banner: drops the Undo offer.
    func dismissDeleted() {
        viewModel.dismissDeleted()
    }

    /// Click on a swatch: opens the category's palette.
    /// - Parameter id: The category.
    func openColorPicker(_ id: String) {
        viewModel.openColorPicker(id)
    }

    /// A palette colour was picked: saves it.
    /// - Parameters:
    ///   - id: The category.
    ///   - color: `#RRGGBB`, or nil for automatic.
    func recolor(_ id: String, _ color: String?) {
        Task { await viewModel.recolor(id, to: color) }
    }

    /// Whether a category's palette is open. Closing it never closes another category's.
    /// - Parameter id: The category.
    /// - Returns: The popover's binding.
    func colorPickerPresented(_ id: String) -> Binding<Bool> {
        Binding(get: { viewModel.colorPickerPresented(id) },
                set: { if !$0 && viewModel.colorPickerFor == id { viewModel.colorPickerFor = nil } })
    }

    /// A category was dragged: saves the new order.
    /// - Parameters:
    ///   - source: The dragged rows' places.
    ///   - destination: Where they were dropped.
    func moveCategories(from source: IndexSet, to destination: Int) {
        Task { await viewModel.move(.category, from: source, to: destination) }
    }

    /// An income source was dragged: saves the new order.
    /// - Parameters:
    ///   - source: The dragged rows' places.
    ///   - destination: Where they were dropped.
    func moveSources(from source: IndexSet, to destination: Int) {
        Task { await viewModel.move(.source, from: source, to: destination) }
    }

    /// Move Up on a category: moves it one place up.
    /// - Parameter id: The category.
    func moveCategoryUp(_ id: String) {
        Task { await viewModel.move(.category, id, by: -1) }
    }

    /// Move Down on a category: moves it one place down.
    /// - Parameter id: The category.
    func moveCategoryDown(_ id: String) {
        Task { await viewModel.move(.category, id, by: 1) }
    }

    /// Move Up on an income source: moves it one place up.
    /// - Parameter id: The source.
    func moveSourceUp(_ id: String) {
        Task { await viewModel.move(.source, id, by: -1) }
    }

    /// Move Down on an income source: moves it one place down.
    /// - Parameter id: The source.
    func moveSourceDown(_ id: String) {
        Task { await viewModel.move(.source, id, by: 1) }
    }

    /// Add under the categories: saves the typed name.
    func addCategory() {
        Task { await viewModel.addCategory() }
    }

    /// Add under the income sources: saves the typed name.
    func addSource() {
        Task { await viewModel.addSource() }
    }

    /// Closing a message: clears the error and the confirmation.
    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
