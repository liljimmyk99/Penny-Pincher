import SwiftUI

extension TransactionsView {
    /// Tall enough for up to five entries, then it scrolls.
    var incomeTableHeight: CGFloat {
        CGFloat(min(viewModel.incomeEntries.count, 5)) * 24 + 32
    }

    func headerResized(_ height: CGFloat) {
        headerHeight = height
    }

    /// What the header leaves of the window (less spacing and padding), but never
    /// so little that the expense list is squeezed: then the page scrolls.
    func remainingHeight(of pageHeight: CGFloat) -> CGFloat {
        max(320, pageHeight - headerHeight - 44)
    }

    func load() async {
        await viewModel.load()
    }

    func searchAllMonths() {
        viewModel.searchAllMonths()
    }

    func retry() {
        Task { await viewModel.load() }
    }

    func monthChanged() {
        Task { await viewModel.monthChanged() }
    }

    func previousMonth() {
        viewModel.month.previous()
    }

    func nextMonth() {
        viewModel.month.next()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }

    func review() {
        viewModel.toggleReview()
    }

    func undoApply() {
        Task { await viewModel.templates.undo() }
    }

    func selectTemplate(_ id: String) {
        Task { await viewModel.templates.select(id) }
    }

    func copyTemplate() {
        let id = viewModel.templates.selectedTemplateID
        Task { await viewModel.templates.apply(id) }
    }

    func startBlank() {
        viewModel.templates.startBlank()
    }

    func applyTemplate(_ id: String) {
        Task { await viewModel.templates.apply(id) }
    }

    func chooseApplyMode(_ request: ApplyChoiceRequest, _ mode: ApplyMode) {
        Task { await viewModel.templates.apply(request, mode: mode) }
    }

    var applyDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingApply != nil },
                set: { if !$0 { viewModel.templates.cancelApply() } })
    }

    func confirmUndo(_ request: UndoApplyRequest) {
        Task { await viewModel.templates.undo(request.applyID) }
    }

    var undoDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingUndo != nil },
                set: { if !$0 { viewModel.templates.cancelUndo() } })
    }

    func confirmAll() {
        Task { await viewModel.confirmAll() }
    }

    func confirmExpense(_ id: String) {
        Task { await viewModel.confirmExpense(id) }
    }

    func confirmIncome(_ id: String) {
        Task { await viewModel.confirmIncome(id) }
    }

    func editExpense(_ id: String) {
        viewModel.editExpense(id)
    }

    func editIncome(_ id: String) {
        viewModel.editIncome(id)
    }

    func editExpenseSelection(_ ids: Set<String>) {
        if ids.count == 1, let id = ids.first { viewModel.editExpense(id) }
    }

    func editIncomeSelection(_ ids: Set<String>) {
        if ids.count == 1, let id = ids.first { viewModel.editIncome(id) }
    }

    func deleteExpense(_ id: String) {
        viewModel.requestDeleteExpense(id)
    }

    func deleteIncome(_ id: String) {
        viewModel.requestDeleteIncome(id)
    }

    /// The Delete key on the expense table.
    func deleteSelection() {
        if viewModel.selection.count == 1, let id = viewModel.selection.first { viewModel.requestDeleteExpense(id) }
    }

    func linkRefund(_ id: String) {
        viewModel.linkRefund(id)
    }

    func showOriginal(_ id: String) {
        viewModel.showOriginal(id)
    }

    func showAllCategories() {
        viewModel.categoryFilter = nil
    }

    func toggleCategory(_ id: String) {
        viewModel.toggleCategory(id)
    }

    func confirmDelete() {
        let request = viewModel.pendingDelete
        Task { await viewModel.confirmDelete(request) }
    }

    func cancelDelete() {
        viewModel.pendingDelete = nil
    }

    var deleteDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.pendingDelete != nil }, set: { if !$0 { viewModel.pendingDelete = nil } })
    }

    func saveExpenseEditor() {
        guard let editor = viewModel.expenseEditor else { return }
        Task { if await editor.save() { viewModel.expenseEditor = nil } }
    }

    func saveIncomeEditor() {
        guard let editor = viewModel.incomeEditor else { return }
        Task { if await editor.save() { viewModel.incomeEditor = nil } }
    }

    func loadLinker() async {
        await viewModel.linker?.load()
    }

    func linkSelected() {
        guard let linker = viewModel.linker else { return }
        Task { if await linker.link() { viewModel.linker = nil } }
    }

    func closeSheets() {
        viewModel.expenseEditor = nil
        viewModel.incomeEditor = nil
        viewModel.linker = nil
    }
}
