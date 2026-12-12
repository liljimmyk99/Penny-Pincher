import SwiftUI

/// The review list between By year and Problems: Merchants to check, filters,
/// the selection bar, the rows, paging and the edit history.
struct ImportRowsSection: View {
    @Bindable var viewModel: ImportReviewViewModel
    let years: [Int]
    @FocusState var tableFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !viewModel.merchantsToCheck.isEmpty {
                ImportMerchantsToCheck(items: viewModel.merchantsToCheck, isWorking: viewModel.isWorking, onUse: useMerchant)
            }
            HStack {
                Text("import.rows.title").font(.headline)
                Spacer()
                ImportHistoryControls(history: viewModel.history, canUndo: viewModel.canUndo, canRedo: viewModel.canRedo,
                                      onUndo: undo, onRedo: redo)
            }
            if let message = viewModel.errorMessage {
                NoticeBanner(message: message, isError: true, onDismiss: viewModel.dismissError)
            }
            ImportRowFilters(filter: viewModel.filter, years: years, onChange: setFilter, onSearch: setSearch)
            if viewModel.hasSelection {
                ImportSelectionBar(
                    selectionText: viewModel.selectionText, total: viewModel.total,
                    offersAllMatching: viewModel.offersSelectAllMatching, isWorking: viewModel.isWorking,
                    onSelectAllMatching: viewModel.selectAllMatching, onEdit: editSelected, onSkip: skip,
                    onRestore: restore, onRevert: revert, onClear: viewModel.clearSelection
                )
            }
            if viewModel.loadFailed {
                Text("import.rows.loadFailed").foregroundStyle(.secondary)
                Button("import.rows.retry", action: reload)
            } else if viewModel.rows.isEmpty && !viewModel.isLoading {
                Text("import.rows.empty").foregroundStyle(.secondary)
            } else {
                HStack {
                    Toggle("import.rows.selectPage", isOn: pageSelected)
                    Spacer()
                    Text("import.rows.total \(viewModel.total)").foregroundStyle(.secondary)
                }
                ImportRowsTable(rows: viewModel.rows, isSelected: viewModel.isSelected, onSelect: select, onEdit: edit)
                    .focusable()
                    .focused($tableFocused)
                HStack {
                    Button("import.rows.previous", systemImage: "chevron.left", action: previousPage)
                        .disabled(viewModel.page <= 1)
                    Text("import.rows.page \(viewModel.page) \(viewModel.pageCount)").monospacedDigit()
                    Button("import.rows.next", systemImage: "chevron.right", action: nextPage)
                        .disabled(viewModel.page >= viewModel.pageCount)
                }
            }
        }
        .task(load)
        .sheet(isPresented: sheetPresented, onDismiss: sheetDismissed) {
            if let binding = draftBinding {
                ImportEditRowsSheet(
                    draft: binding, categories: viewModel.categories, sources: viewModel.sources,
                    suggestions: viewModel.merchantSuggestions(for: binding.wrappedValue.merchant),
                    createsMerchant: viewModel.createsMerchant(binding.wrappedValue.merchant),
                    datePreview: viewModel.datePreview, isWorking: viewModel.isWorking,
                    onMerchantTyped: { _ in }, onApply: apply, onCancel: viewModel.cancelEdit
                )
            }
        }
        .onChange(of: viewModel.selectedCount, announceSelection)
        .onChange(of: viewModel.resultMessage, announceResult)
    }
}
