import SwiftUI

extension SearchView {
    @Sendable func load() async { await viewModel.load() }
    func retry() { Task { await viewModel.runSearch() } }
    func loadMore() { Task { await viewModel.loadMore() } }
    func sort(_ order: [SearchSort]) { Task { await viewModel.setSort(order) } }
    func setFilter(_ filter: SearchFilter) { Task { await viewModel.setFilter(filter) } }
    func clearFilters() { Task { await viewModel.clearFilters() } }
    func select(_ entry: SearchEntry, _ on: Bool) { viewModel.setSelected(entry, on) }
    func edit(_ entry: SearchEntry) { viewModel.edit(entry: entry) }
    func editSelected() { viewModel.editSelected() }
    func selectAllMatching() { viewModel.selectAllMatching() }
    func clearSelection() { viewModel.clearSelection() }
    func requestDelete() { Task { await viewModel.requestDelete() } }
    func confirmDelete(_ pending: PendingDeletion) { Task { await viewModel.confirmDelete(pending) } }
    func cancelEdit() { viewModel.cancelEdit() }
    func saveExpenseEditor() {
        guard let editor = viewModel.expenseEditor else { return }
        Task { if await editor.save() { viewModel.expenseEditor = nil } }
    }
    func saveIncomeEditor() {
        guard let editor = viewModel.incomeEditor else { return }
        Task { if await editor.save() { viewModel.incomeEditor = nil } }
    }
    func closeEditors() { viewModel.closeEditors() }
    func apply() { Task { await viewModel.applyEdit() } }
    func undo() { Task { await viewModel.undo() } }
    func redo() { Task { await viewModel.redo() } }
    func undoApplied() { Task { await viewModel.undoLastApplied() } }
    func dismissError() { viewModel.dismissError() }
    func dismissResult() {
        viewModel.dismissResult()
        viewModel.dismissApplied()
    }

    /// A merchant from the strip becomes the search text.
    func chooseMerchant(_ merchant: SearchMerchant) { query = merchant.name }

    /// The search runs 250 ms after typing stops (the task is cancelled by the next keystroke).
    @Sendable func debounceQuery() async {
        if query != viewModel.filter.query {
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
        }
        await viewModel.setQuery(query)
    }

    /// Clearing the filters (or another screen setting the text) updates the field.
    func syncQuery() {
        if query != viewModel.filter.query { query = viewModel.filter.query }
    }

    /// ⌘F: move the keyboard to the toolbar field.
    func focusRequested() {
        guard viewModel.wantsFocus else { return }
        searchFocused = true
        viewModel.wantsFocus = false
    }

    /// Near matches for the typed merchant, once typing pauses.
    @Sendable func suggestMerchants() async {
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        await viewModel.loadSimilarMerchants(for: viewModel.draft?.merchant ?? "")
    }

    /// The sheet's dry run, 300 ms after the fields settle.
    @Sendable func previewDraft() async {
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        await viewModel.refreshPreview()
    }

    var pageSelected: Binding<Bool> {
        Binding(get: { viewModel.pageIsSelected }, set: { viewModel.selectPage($0) })
    }

    var sheetPresented: Binding<Bool> {
        Binding(get: { viewModel.draft != nil }, set: { if !$0 { viewModel.cancelEdit() } })
    }

    var deletePresented: Binding<Bool> {
        Binding(get: { viewModel.pendingDeletion != nil }, set: { if !$0 { viewModel.cancelDelete() } })
    }

    var draftBinding: Binding<BulkEditDraft>? {
        guard viewModel.draft != nil else { return nil }
        return Binding(get: { viewModel.draft ?? BulkEditDraft(scope: .expenses) }, set: { viewModel.draft = $0 })
    }
}
