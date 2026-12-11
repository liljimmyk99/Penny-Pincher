import SwiftUI

extension QuickAddView {
    func appeared() async {
        await viewModel.appeared()
    }

    func retry() {
        Task { await viewModel.retry() }
    }

    func save() {
        Task { await viewModel.save() }
    }

    func focusMerchant() {
        focus = .merchant
    }
}
