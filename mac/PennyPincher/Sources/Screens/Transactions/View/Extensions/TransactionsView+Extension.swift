import SwiftUI

extension TransactionsView {
    /// Tall enough for up to five entries, then it scrolls.
    var incomeTableHeight: CGFloat {
        CGFloat(min(viewModel.incomeEntries.count, 5)) * 24 + 32
    }

    /// The header changed size: the expense list takes what is left.
    /// - Parameter height: The header's height in points.
    func headerResized(_ height: CGFloat) {
        headerHeight = height
    }

    /// What the header leaves of the window (less spacing and padding), but never
    /// so little that the expense list is squeezed: then the page scrolls.
    /// - Parameter pageHeight: The window's content height in points.
    /// - Returns: The list's height in points, at least 320.
    func remainingHeight(of pageHeight: CGFloat) -> CGFloat {
        max(320, pageHeight - headerHeight - 44)
    }

    /// The screen appeared: loads the month.
    func load() async {
        await viewModel.load()
    }

    /// Search all months: opens Search with the filter text.
    func searchAllMonths() {
        viewModel.searchAllMonths()
    }

    /// Retry on the failed state: loads the month again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// The month changed: loads the new one.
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

    /// Closing the message: clears errors and confirmations.
    func dismissMessages() {
        viewModel.dismissMessages()
    }

    /// Review on the banner: shows only the unconfirmed entries, or all again.
    func review() {
        viewModel.toggleReview()
    }

    /// Undo on the banner: undoes the month's latest template apply.
    func undoApply() {
        Task { await viewModel.templates.undo() }
    }

    /// A template was picked in the new-month offer: loads it.
    /// - Parameter id: The template.
    func selectTemplate(_ id: String) {
        Task { await viewModel.templates.select(id) }
    }

    /// Copy template in the new-month offer: applies the picked template to the month.
    func copyTemplate() {
        let id = viewModel.templates.selectedTemplateID
        Task { await viewModel.templates.apply(id) }
    }

    /// Start blank: hides the new-month offer.
    func startBlank() {
        viewModel.templates.startBlank()
    }

    /// A template in the apply menu: applies it to the month.
    /// - Parameter id: The template.
    func applyTemplate(_ id: String) {
        Task { await viewModel.templates.apply(id) }
    }

    /// A choice in the apply dialog: applies the template that way.
    /// - Parameters:
    ///   - request: What the dialog asked about.
    ///   - mode: Add missing items or replace the month.
    func chooseApplyMode(_ request: ApplyChoiceRequest, _ mode: ApplyMode) {
        Task { await viewModel.templates.apply(request, mode: mode) }
    }

    var applyDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingApply != nil },
                set: { if !$0 { viewModel.templates.cancelApply() } })
    }

    /// Undo in the dialog: undoes the apply it asked about.
    /// - Parameter request: What the dialog showed.
    func confirmUndo(_ request: UndoApplyRequest) {
        Task { await viewModel.templates.undo(request.applyID) }
    }

    var undoDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingUndo != nil },
                set: { if !$0 { viewModel.templates.cancelUndo() } })
    }

    /// Confirm all as-is: confirms every entry in the month.
    func confirmAll() {
        Task { await viewModel.confirmAll() }
    }

    /// Confirm on an expense: confirms it unchanged.
    /// - Parameter id: The expense.
    func confirmExpense(_ id: String) {
        Task { await viewModel.confirmExpense(id) }
    }

    /// Confirm on an income entry: confirms it unchanged.
    /// - Parameter id: The entry.
    func confirmIncome(_ id: String) {
        Task { await viewModel.confirmIncome(id) }
    }

    /// Edit on an expense: opens its editor.
    /// - Parameter id: The expense.
    func editExpense(_ id: String) {
        viewModel.editExpense(id)
    }

    /// Edit on an income entry: opens its editor.
    /// - Parameter id: The entry.
    func editIncome(_ id: String) {
        viewModel.editIncome(id)
    }

    /// Double-click or Return in the expense table: opens the editor when one row is chosen.
    /// - Parameter ids: The chosen rows.
    func editExpenseSelection(_ ids: Set<String>) {
        if ids.count == 1, let id = ids.first { viewModel.editExpense(id) }
    }

    /// Double-click or Return in the income table: opens the editor when one row is chosen.
    /// - Parameter ids: The chosen rows.
    func editIncomeSelection(_ ids: Set<String>) {
        if ids.count == 1, let id = ids.first { viewModel.editIncome(id) }
    }

    /// Delete on an expense: asks for confirmation.
    /// - Parameter id: The expense.
    func deleteExpense(_ id: String) {
        viewModel.requestDeleteExpense(id)
    }

    /// Delete on an income entry: asks for confirmation.
    /// - Parameter id: The entry.
    func deleteIncome(_ id: String) {
        viewModel.requestDeleteIncome(id)
    }

    /// The Delete key on the expense table.
    func deleteSelection() {
        if viewModel.selection.count == 1, let id = viewModel.selection.first { viewModel.requestDeleteExpense(id) }
    }

    /// Link… on a refund: opens the sheet to pick its original.
    /// - Parameter id: The refund.
    func linkRefund(_ id: String) {
        viewModel.linkRefund(id)
    }

    /// "Refund for …" on a refund: selects the original, switching month if needed.
    /// - Parameter id: The refund.
    func showOriginal(_ id: String) {
        viewModel.showOriginal(id)
    }

    /// The All category chip: shows every category.
    func showAllCategories() {
        viewModel.categoryFilter = nil
    }

    /// A category chip: shows only that category, or all again.
    /// - Parameter id: The category.
    func toggleCategory(_ id: String) {
        viewModel.toggleCategory(id)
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

    /// Save in the expense editor: closes it when saving worked.
    func saveExpenseEditor() {
        guard let editor = viewModel.expenseEditor else { return }
        Task { if await editor.save() { viewModel.expenseEditor = nil } }
    }

    /// Save in the income editor: closes it when saving worked.
    func saveIncomeEditor() {
        guard let editor = viewModel.incomeEditor else { return }
        Task { if await editor.save() { viewModel.incomeEditor = nil } }
    }

    /// The Link… sheet appeared: loads the expenses to pick from.
    func loadLinker() async {
        await viewModel.linker?.load()
    }

    /// Link in the sheet: links the picked expense and closes it when that worked.
    func linkSelected() {
        guard let linker = viewModel.linker else { return }
        Task { if await linker.link() { viewModel.linker = nil } }
    }

    /// Cancel in a sheet: closes the editors and the Link… sheet.
    func closeSheets() {
        viewModel.expenseEditor = nil
        viewModel.incomeEditor = nil
        viewModel.linker = nil
    }

    /// A tick in the row's Labels menu.
    /// - Parameters:
    ///   - id: The expense.
    ///   - labelIDs: Every label it should carry.
    func setLabels(_ id: String, _ labelIDs: [String]) {
        Task { await viewModel.setLabels(id, labelIDs) }
    }
}
