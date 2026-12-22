import SwiftUI

extension DataSectionView {
    /// Export: fetches the file and asks where to save it.
    func export() {
        Task { await viewModel.export() }
    }

    /// Delete all data…: opens the confirmation.
    func requestDeleteAll() {
        viewModel.requestDeleteAll()
    }

    /// Typing in the confirmation field: clears its error.
    func confirmEdited() {
        viewModel.confirmEdited()
    }

    /// Delete in the confirmation: deletes all data once `DELETE` is typed.
    func deleteAll() {
        Task { await viewModel.deleteAll() }
    }

    /// Cancel in the confirmation: closes it.
    func cancelDeleteAll() {
        viewModel.cancelDeleteAll()
    }

    /// Closing the message: clears it.
    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
