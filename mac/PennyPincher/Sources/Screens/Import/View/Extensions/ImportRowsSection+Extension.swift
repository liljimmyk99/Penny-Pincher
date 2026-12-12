import SwiftUI

extension ImportRowsSection {
    @Sendable func load() async { await viewModel.load() }
    func reload() { Task { await viewModel.reload() } }
    func setFilter(_ filter: ImportRowFilter) { Task { await viewModel.setFilter(filter) } }
    func setSearch(_ text: String) { Task { await viewModel.setSearch(text) } }
    func previousPage() { Task { await viewModel.goTo(page: viewModel.page - 1) } }
    func nextPage() { Task { await viewModel.goTo(page: viewModel.page + 1) } }
    func select(_ row: ImportReviewRow, _ on: Bool) { viewModel.setSelected(row, on) }
    func edit(_ row: ImportReviewRow) { viewModel.edit(row: row) }
    func editSelected() { viewModel.editSelected() }
    func skip() { Task { await viewModel.skip() } }
    func restore() { Task { await viewModel.restore() } }
    func revert() { Task { await viewModel.revert() } }
    func undo() { Task { await viewModel.undo() } }
    func redo() { Task { await viewModel.redo() } }
    func apply() { Task { await viewModel.applyEdit() } }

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

    func announceSelection(_ old: Int, _ count: Int) {
        guard count != old else { return }
        AccessibilityNotification.Announcement(viewModel.selectionText).post()
    }

    func announceResult(_ old: String?, _ message: String?) {
        guard let message else { return }
        AccessibilityNotification.Announcement(message).post()
    }
}
