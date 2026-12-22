import SwiftUI

extension ImportRowsSection {
    /// The section appeared: loads the rows, pickers, history and merchants to check.
    @Sendable func load() async { await viewModel.load() }
    /// Retry on the failed state: loads the page again.
    func reload() { Task { await viewModel.reload() } }
    /// A filter picker changed: shows the first page of the matching rows.
    /// - Parameter filter: The new filter.
    func setFilter(_ filter: ImportRowFilter) { Task { await viewModel.setFilter(filter) } }
    /// Typing in the search field paused: narrows the rows to the text.
    /// - Parameter text: The search text.
    func setSearch(_ text: String) { Task { await viewModel.setSearch(text) } }
    /// The back button: shows the page before.
    func previousPage() { Task { await viewModel.goTo(page: viewModel.page - 1) } }
    /// The forward button: shows the page after.
    func nextPage() { Task { await viewModel.goTo(page: viewModel.page + 1) } }
    /// A row's checkbox: adds it to the selection or takes it out.
    /// - Parameters:
    ///   - row: The row.
    ///   - on: Whether it is now checked.
    func select(_ row: ImportReviewRow, _ on: Bool) { viewModel.setSelected(row, on) }
    /// A row's Edit button: opens the edit sheet for it.
    /// - Parameter row: The row.
    func edit(_ row: ImportReviewRow) { viewModel.edit(row: row) }
    /// Edit selected: opens the edit sheet for the selection.
    func editSelected() { viewModel.editSelected() }
    /// Skip: leaves the selected rows out of the import.
    func skip() { Task { await viewModel.skip() } }
    /// Restore: brings the selected rows back into the import.
    func restore() { Task { await viewModel.restore() } }
    /// Revert to file: puts the selected rows back to the file's values.
    func revert() { Task { await viewModel.revert() } }
    /// Undo: takes back the last step.
    func undo() { Task { await viewModel.undo() } }
    /// Redo: repeats the step undone last.
    func redo() { Task { await viewModel.redo() } }
    /// Apply in the edit sheet: sends the changed fields.
    func apply() { Task { await viewModel.applyEdit() } }

    /// "Use …" on a merchant to check: gives its rows the stored name.
    /// - Parameters:
    ///   - merchant: The stored merchant's name.
    ///   - item: The spelling and its rows.
    func useMerchant(_ merchant: String, _ item: ImportMerchantToCheck) {
        Task { await viewModel.useMerchant(merchant, for: item) }
    }

    var pageSelected: Binding<Bool> {
        Binding(get: { viewModel.pageIsSelected }, set: { viewModel.selectPage($0) })
    }

    var sheetPresented: Binding<Bool> {
        Binding(get: { viewModel.draft != nil }, set: { if !$0 { viewModel.cancelEdit() } })
    }

    var draftBinding: Binding<ImportEditDraft>? {
        guard viewModel.draft != nil else { return nil }
        return Binding(get: { viewModel.draft ?? ImportEditDraft(scope: .expenses) }, set: { viewModel.draft = $0 })
    }

    /// Focus goes back to the table when the sheet closes.
    func sheetDismissed() { tableFocused = true }

    /// The selection changed: reads the new count out with VoiceOver.
    /// - Parameters:
    ///   - old: The count before.
    ///   - count: The count now.
    func announceSelection(_ old: Int, _ count: Int) {
        guard count != old else { return }
        AccessibilityNotification.Announcement(viewModel.selectionText).post()
    }

    /// An action finished: reads its result out with VoiceOver.
    /// - Parameters:
    ///   - old: Unused; `onChange` passes it.
    ///   - message: The result, or nil when it was cleared.
    func announceResult(_ old: String?, _ message: String?) {
        guard let message else { return }
        AccessibilityNotification.Announcement(message).post()
    }
}
