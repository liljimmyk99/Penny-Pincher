import SwiftUI

extension SearchView {
    /// The screen appeared: loads the results, pickers and edit history.
    @Sendable func load() async { await viewModel.load() }
    /// Retry on the failed state: runs the search again.
    func retry() { Task { await viewModel.runSearch() } }
    /// Load more: adds the next page.
    func loadMore() { Task { await viewModel.loadMore() } }
    /// A column heading was clicked: sorts by it.
    /// - Parameter order: The table's sort order; the first one counts.
    func sort(_ order: [SearchSort]) { Task { await viewModel.setSort(order) } }
    /// A filter changed: searches with it.
    /// - Parameter filter: The new filter.
    func setFilter(_ filter: SearchFilter) { Task { await viewModel.setFilter(filter) } }
    /// Clear filters: removes them, keeping the text and the tab.
    func clearFilters() { Task { await viewModel.clearFilters() } }
    /// A row's checkbox: adds the entry to the selection or takes it out.
    /// - Parameters:
    ///   - entry: The entry.
    ///   - on: Whether it is now checked.
    func select(_ entry: SearchEntry, _ on: Bool) { viewModel.setSelected(entry, on) }
    /// A row's Edit: opens the expense or income editor.
    /// - Parameter entry: The entry.
    func edit(_ entry: SearchEntry) { viewModel.edit(entry: entry) }
    /// Edit selected: opens the bulk edit sheet.
    func editSelected() { viewModel.editSelected() }
    /// Select all matching: selects every entry the search matches.
    func selectAllMatching() { viewModel.selectAllMatching() }
    /// Clear selection: selects nothing.
    func clearSelection() { viewModel.clearSelection() }
    /// Delete selected: counts what would go, then asks for confirmation.
    func requestDelete() { Task { await viewModel.requestDelete() } }
    /// Delete in the dialog: deletes what it asked about.
    /// - Parameter pending: What the dialog showed.
    func confirmDelete(_ pending: PendingDeletion) { Task { await viewModel.confirmDelete(pending) } }
    /// Cancel in the bulk edit sheet: closes it.
    func cancelEdit() { viewModel.cancelEdit() }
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
    /// Cancel in an editor: closes it.
    func closeEditors() { viewModel.closeEditors() }
    /// Apply in the bulk edit sheet: makes the edit.
    func apply() { Task { await viewModel.applyEdit() } }
    /// Undo: takes back the newest edit or delete.
    func undo() { Task { await viewModel.undo() } }
    /// Redo: repeats the one undone last.
    func redo() { Task { await viewModel.redo() } }
    /// Undo on the banner: takes back the edit or delete it is about.
    func undoApplied() { Task { await viewModel.undoLastApplied() } }
    /// Closing the error banner: clears it.
    func dismissError() { viewModel.dismissError() }
    /// Closing the result banner: clears it with its Undo.
    func dismissResult() {
        viewModel.dismissResult()
        viewModel.dismissApplied()
    }

    /// A merchant from the strip becomes the search text.
    /// - Parameter merchant: The merchant.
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
