import SwiftUI

extension ServerSectionView {
    /// Typing in the address: clears its error.
    func addressEdited() {
        viewModel.addressEdited()
    }

    /// Test connection: checks the typed address, or the one in use.
    func test() {
        Task { await viewModel.testConnection() }
    }

    /// Revert: puts back the address in use.
    func revert() {
        viewModel.revert()
    }

    /// Save: checks the address, then asks for confirmation.
    func save() {
        viewModel.requestSave()
    }

    /// Change in the dialog: signs out and switches to the new server.
    func confirm() {
        Task { await viewModel.confirmSave() }
    }

    /// Cancel in the dialog: keeps the server in use.
    func cancel() {
        viewModel.cancelChange()
    }
}
