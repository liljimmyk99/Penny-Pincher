import SwiftUI

extension ServerSectionView {
    func addressEdited() {
        viewModel.addressEdited()
    }

    func test() {
        Task { await viewModel.testConnection() }
    }

    func revert() {
        viewModel.revert()
    }

    func save() {
        viewModel.requestSave()
    }

    func confirm() {
        Task { await viewModel.confirmSave() }
    }

    func cancel() {
        viewModel.cancelChange()
    }
}
