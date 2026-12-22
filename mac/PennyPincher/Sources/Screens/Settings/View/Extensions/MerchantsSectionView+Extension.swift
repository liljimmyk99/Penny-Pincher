import SwiftUI

extension MerchantsSectionView {
    /// The section appeared or the search text changed: loads the matching merchants.
    func searchChanged() async {
        await viewModel.searchChanged()
    }

    /// Retry on the failed state: loads the list again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// Edit on a row: opens the edit sheet.
    /// - Parameter id: The merchant.
    func edit(_ id: String) {
        viewModel.beginEdit(id)
    }

    /// Edit in the toolbar: opens the edit sheet for the one selected merchant.
    func editSelected() {
        viewModel.editSelected()
    }

    /// Save name in the edit sheet: saves the new name.
    func commitRename() {
        Task { await viewModel.commitRename() }
    }

    /// Merge: opens the merge sheet for the selected merchants.
    func beginMerge() {
        viewModel.beginMerge()
    }

    /// Merge on a suggested pair: opens the merge sheet for the two.
    /// - Parameter pair: The pair.
    func merge(_ pair: MerchantSuggestion) {
        viewModel.beginMerge(pair)
    }

    /// Dismiss on a suggested pair: hides it for good.
    /// - Parameter pair: The pair.
    func dismissSuggestion(_ pair: MerchantSuggestion) {
        Task { await viewModel.dismiss(pair) }
    }

    /// Merge in the sheet: merges the merchants.
    func confirmMerge() {
        Task { await viewModel.confirmMerge() }
    }

    /// Cancel in the merge sheet: closes it.
    func cancelMerge() {
        viewModel.cancelMerge()
    }

    /// Undo on the banner: takes the last merge back.
    func undoMerge() {
        Task { await viewModel.undoMerge() }
    }

    /// Closing the banner: drops the Undo offer.
    func dismissMergeUndo() {
        viewModel.dismissMergeUndo()
    }

    /// Delete on a row: asks for confirmation.
    /// - Parameter id: The merchant.
    func requestDelete(_ id: String) {
        viewModel.requestDelete(id)
    }

    /// Delete in the dialog: deletes what it asked about. The merchant is read first, because the
    /// dialog clears it as it closes.
    func confirmDelete() {
        let target = viewModel.deleteTarget
        Task { await viewModel.confirmDelete(target) }
    }

    /// Cancel in the dialog: deletes nothing.
    func cancelDelete() {
        viewModel.cancelDelete()
    }

    /// Closing a message: clears the error and the confirmation.
    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
