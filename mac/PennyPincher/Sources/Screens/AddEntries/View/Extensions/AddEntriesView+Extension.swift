import SwiftUI

extension AddEntriesView {
    /// The screen appeared: loads its data, then puts the focus in the first blank row.
    func load() async {
        await viewModel.load()
        focusFirstBlankRow()
    }

    /// Retry on the failed state: loads the screen again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// The month changed: blank rows, the income form and the month's income follow it.
    func monthChanged() {
        Task { await viewModel.monthChanged() }
    }

    /// The month switcher's back button: shows the month before.
    func previousMonth() {
        viewModel.month.previous()
    }

    /// The month switcher's forward button: shows the month after.
    func nextMonth() {
        viewModel.month.next()
    }

    /// Puts the focus in the merchant field of the first blank row, adding one if none is.
    func focusFirstBlankRow() {
        focus = .merchant(viewModel.firstBlankRow())
    }

    /// Return in a row: on to the next row's merchant, adding a row at the end.
    /// - Parameter id: The row Return was pressed in.
    func rowSubmitted(_ id: UUID) {
        focus = .merchant(viewModel.rowAfter(id))
    }

    /// Add row: adds an expense row and focuses its merchant.
    func addRow() {
        focus = .merchant(viewModel.addRow())
    }

    /// Add refund: adds a refund row and focuses its merchant.
    func addRefund() {
        focus = .merchant(viewModel.addRow(refund: true))
    }

    /// A row's remove button: takes the row out.
    /// - Parameter id: The row.
    func removeRow(_ id: UUID) {
        viewModel.removeRow(id)
    }

    /// Typing in a merchant field: updates its suggestions.
    /// - Parameter id: The row.
    func merchantChanged(_ id: UUID) {
        viewModel.merchantChanged(id)
    }

    /// A refund row asks for the merchant's past expenses to link to.
    /// - Parameter id: The row.
    func loadRefundCandidates(_ id: UUID) {
        Task { await viewModel.loadRefundCandidates(id) }
    }

    /// The category picker's value for a row. Choosing one keeps a merchant's usual category from
    /// replacing it.
    /// - Parameter id: The row.
    /// - Returns: The category's id, or empty for none.
    func categoryBinding(_ id: UUID) -> Binding<String> {
        Binding(
            get: { viewModel.rows.first { $0.id == id }?.categoryID ?? "" },
            set: { viewModel.setCategory(id, $0) }
        )
    }

    /// The "Refund for" picker's value for a row. Choosing an expense also takes its category.
    /// - Parameter id: The row.
    /// - Returns: The original expense's id, or nil for not linked.
    func refundLinkBinding(_ id: UUID) -> Binding<String?> {
        Binding(
            get: { viewModel.rows.first { $0.id == id }?.refundedExpenseID },
            set: { viewModel.setRefundLink(id, $0) }
        )
    }

    /// Save expenses: saves every filled row and, when it worked, focuses the new blank one.
    func saveExpenses() {
        Task {
            await viewModel.saveExpenses()
            if viewModel.statusMessage != nil { focusFirstBlankRow() }
        }
    }

    /// Save income: saves the entry and, when it worked, focuses Gross for the next one.
    func saveIncome() {
        Task {
            await viewModel.saveIncome()
            if viewModel.statusMessage != nil { focus = .incomeGross }
        }
    }

    /// Closing the message: clears the confirmation and errors.
    func dismissStatus() {
        viewModel.dismissStatus()
    }
}
