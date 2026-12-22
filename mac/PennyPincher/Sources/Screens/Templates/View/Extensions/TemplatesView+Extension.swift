import SwiftUI

extension TemplatesView {
    /// The screen appeared: loads the templates and pickers.
    func load() async {
        await viewModel.load()
    }

    /// Retry on the failed state: loads them again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// A template was picked in the list: loads its items.
    func selectionChanged() {
        Task { await viewModel.selectionChanged() }
    }

    /// Closing the message: clears errors and confirmations.
    func dismissMessages() {
        viewModel.dismissMessages()
    }

    /// Create: adds an empty template with the typed name.
    func createTemplate() {
        Task { await viewModel.createTemplate() }
    }

    /// Rename: opens the rename dialog.
    func beginRename() {
        viewModel.beginRename()
    }

    /// Save in the rename dialog: saves the new name.
    func commitRename() {
        Task { await viewModel.commitRename() }
    }

    /// Duplicate: copies the chosen template and selects the copy.
    func duplicateTemplate() {
        Task { await viewModel.duplicateTemplate() }
    }

    /// Delete template: asks for confirmation.
    func deleteTemplate() {
        viewModel.requestDeleteTemplate()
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

    /// Add under a category: opens the editor for a new expense item.
    /// - Parameter categoryID: The category.
    func addExpense(_ categoryID: String) {
        viewModel.addExpenseItem(in: categoryID)
    }

    /// Edit on an expense item: opens its editor.
    /// - Parameter id: The item.
    func editExpense(_ id: String) {
        viewModel.editExpenseItem(id)
    }

    /// Remove on an expense item: asks for confirmation.
    /// - Parameter id: The item.
    func removeExpense(_ id: String) {
        viewModel.requestRemoveExpenseItem(id)
    }

    /// Add under the income: opens the editor for a new income item.
    func addIncome() {
        viewModel.addIncomeItem()
    }

    /// Edit on an income item: opens its editor.
    /// - Parameter id: The item.
    func editIncome(_ id: String) {
        viewModel.editIncomeItem(id)
    }

    /// Remove on an income item: asks for confirmation.
    /// - Parameter id: The item.
    func removeIncome(_ id: String) {
        viewModel.requestRemoveIncomeItem(id)
    }

    /// Save in the expense item editor: closes it when saving worked.
    func saveExpenseEditor() {
        guard let editor = viewModel.expenseEditor else { return }
        Task { if await editor.save() { viewModel.expenseEditor = nil } }
    }

    /// Save in the income item editor: closes it when saving worked.
    func saveIncomeEditor() {
        guard let editor = viewModel.incomeEditor else { return }
        Task { if await editor.save() { viewModel.incomeEditor = nil } }
    }

    /// Cancel in a sheet: closes the editors and the apply sheet.
    func closeSheets() {
        viewModel.expenseEditor = nil
        viewModel.incomeEditor = nil
        viewModel.showsApplySheet = false
    }

    /// Apply to month…: opens the apply sheet.
    func beginApply() {
        viewModel.beginApply()
    }

    /// The apply sheet's back button: picks the month before.
    func previousApplyMonth() {
        viewModel.applyMonth.previous()
    }

    /// The apply sheet's forward button: picks the month after.
    func nextApplyMonth() {
        viewModel.applyMonth.next()
    }

    /// Apply in the sheet: applies the template to the picked month.
    func apply() {
        Task { await viewModel.apply() }
    }

    /// A choice in the apply dialog: applies the template that way.
    /// - Parameters:
    ///   - request: What the dialog asked about.
    ///   - mode: Add missing items or replace the month.
    func chooseApplyMode(_ request: ApplyChoiceRequest, _ mode: ApplyMode) {
        Task { await viewModel.apply(request, mode: mode) }
    }

    var applyDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.applier.pendingApply != nil },
                set: { if !$0 { viewModel.applier.cancelApply() } })
    }

    var noticeUndo: (() -> Void)? {
        guard viewModel.noticeOffersUndo else { return nil }
        return { undoApply() }
    }

    /// Undo on the message: undoes the apply.
    func undoApply() {
        Task { await viewModel.applier.undo() }
    }

    /// Undo in the dialog: undoes the apply it asked about.
    /// - Parameter request: What the dialog showed.
    func confirmUndo(_ request: UndoApplyRequest) {
        Task { await viewModel.applier.undo(request.applyID) }
    }

    var undoDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.applier.pendingUndo != nil },
                set: { if !$0 { viewModel.applier.cancelUndo() } })
    }
}
