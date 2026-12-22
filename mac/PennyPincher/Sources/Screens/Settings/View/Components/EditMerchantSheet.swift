import SwiftUI

/// A merchant's name and its transactions (#420), with Search's table, bulk edit, delete and undo.
struct EditMerchantSheet: View {
    @Bindable var viewModel: MerchantsSettingsViewModel
    @Bindable var entries: SearchViewModel
    let onSaveName: () -> Void
    let onDone: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(viewModel.editTitle)
                .font(.title3.weight(.semibold))
            HStack {
                TextField("merchants.rename.label", text: $viewModel.renameText)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(onSaveName)
                    .onChange(of: viewModel.renameText, viewModel.renameEdited)
                Button("merchants.edit.saveName", action: onSaveName)
                    .disabled(viewModel.isWorking)
            }
            FieldError(message: viewModel.renameError)
            if let message = entries.errorMessage, !entries.loadFailed {
                NoticeBanner(message: message, isError: true, onDismiss: entries.dismissError)
            }
            if let message = entries.resultMessage {
                AppliedEditBanner(message: message, canUndo: entries.lastApplied != nil && entries.canUndo,
                                  onUndo: undo, onDismiss: dismissResult)
            }
            if entries.hasSelection {
                SearchSelectionBar(selectionText: entries.selectionText, total: entries.matchingCount, offersAllMatching: false,
                                   isTooMany: false, isWorking: entries.isWorking, onSelectAllMatching: {},
                                   onEdit: entries.editSelected, onDelete: requestDelete, onClear: entries.clearSelection)
            }
            if entries.loadFailed {
                LoadFailedView(message: entries.errorMessage ?? String(localized: "search.error.load"), onRetry: retry)
            } else if !entries.hasSearched {
                ProgressView("common.loading").frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if !entries.hasResults {
                ContentUnavailableView("merchants.edit.empty", systemImage: "tray")
            } else {
                HStack {
                    Toggle("search.selectPage", isOn: Binding(get: { entries.pageIsSelected }, set: { entries.selectPage($0) }))
                    Spacer()
                    Text("merchants.entries \(entries.matchingCount)").foregroundStyle(.secondary).monospacedDigit()
                }
                SearchResultsTable(entries: entries.entries, query: "", sort: entries.sort, onSort: sort,
                                   categoryName: entries.categoryName, isSelected: entries.isSelected,
                                   onSelect: entries.setSelected, onEdit: entries.edit)
            }
            HStack {
                Spacer()
                Button("common.done", action: onDone).keyboardShortcut(.cancelAction)
            }
        }
        .padding(20)
        .frame(width: 860, height: 560)
        .task(entries.load)
        .modifier(SearchEditing(viewModel: entries))
    }

    /// Retry on the failed state: loads the transactions again.
    private func retry() { Task { await entries.runSearch() } }
    /// A column heading was clicked: sorts by it.
    /// - Parameter order: The table's sort order; the first one counts.
    private func sort(_ order: [SearchSort]) { Task { await entries.setSort(order) } }
    /// Delete selected: counts what would go, then asks for confirmation.
    private func requestDelete() { Task { await entries.requestDelete() } }
    /// Undo on the banner: takes back the edit or delete it is about.
    private func undo() { Task { await entries.undoLastApplied() } }
    /// Closing the result banner: clears it with its Undo.
    private func dismissResult() {
        entries.dismissResult()
        entries.dismissApplied()
    }
}
