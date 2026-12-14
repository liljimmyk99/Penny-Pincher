import SwiftUI

extension DataSectionView {
    func export() {
        Task { await viewModel.export() }
    }

    func requestDeleteAll() {
        viewModel.requestDeleteAll()
    }

    func confirmEdited() {
        viewModel.confirmEdited()
    }

    func deleteAll() {
        Task { await viewModel.deleteAll() }
    }

    func cancelDeleteAll() {
        viewModel.cancelDeleteAll()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
