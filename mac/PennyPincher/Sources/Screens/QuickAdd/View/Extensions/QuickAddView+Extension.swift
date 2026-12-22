import SwiftUI

extension QuickAddView {
    /// The form opened: loads the categories and takes the focus.
    func appeared() async {
        await viewModel.appeared()
    }

    /// Retry on the failed state: loads the categories again.
    func retry() {
        Task { await viewModel.retry() }
    }

    /// Return or Save: saves the expense.
    func save() {
        Task { await viewModel.save() }
    }

    /// Puts the focus in the merchant field.
    func focusMerchant() {
        focus = .merchant
    }
}
