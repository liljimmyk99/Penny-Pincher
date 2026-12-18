import SwiftUI

extension MerchantsSectionView {
    func searchChanged() async {
        await viewModel.searchChanged()
    }

    func retry() {
        Task { await viewModel.load() }
    }

    func rename(_ id: String) {
        viewModel.beginRename(id)
    }

    func renameSelected() {
        viewModel.renameSelected()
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

    func beginMerge() {
        viewModel.beginMerge()
    }

    func merge(_ pair: MerchantSuggestion) {
        viewModel.beginMerge(pair)
    }

    func dismissSuggestion(_ pair: MerchantSuggestion) {
        Task { await viewModel.dismiss(pair) }
    }

    func confirmMerge() {
        Task { await viewModel.confirmMerge() }
    }

    func cancelMerge() {
        viewModel.cancelMerge()
    }

    func undoMerge() {
        Task { await viewModel.undoMerge() }
    }

    func dismissMergeUndo() {
        viewModel.dismissMergeUndo()
    }

    func requestDelete(_ id: String) {
        viewModel.requestDelete(id)
    }

    func confirmDelete() {
        let target = viewModel.deleteTarget
        Task { await viewModel.confirmDelete(target) }
    }

    func cancelDelete() {
        viewModel.cancelDelete()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
