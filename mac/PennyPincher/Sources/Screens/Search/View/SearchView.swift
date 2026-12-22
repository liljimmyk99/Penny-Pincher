import SwiftUI

/// Search over saved entries and bulk edit of what it finds (§6.16).
struct SearchView: View {
    @Bindable var viewModel: SearchViewModel
    @State var query = ""
    @State var showsHistory = false
    @FocusState var searchFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let message = viewModel.errorMessage {
                NoticeBanner(message: message, isError: true, onDismiss: dismissError)
            }
            if let message = viewModel.resultMessage {
                AppliedEditBanner(message: message, canUndo: viewModel.lastApplied != nil && viewModel.canUndo,
                                  onUndo: undoApplied, onDismiss: dismissResult)
            }
            SearchFilterBar(filter: viewModel.filter, counts: viewModel.counts, years: viewModel.years(),
                            periodLabel: viewModel.periodLabel, chips: viewModel.activeFilters,
                            categories: viewModel.categories, sources: viewModel.sources, labels: viewModel.labels,
                            onChange: setFilter, onClear: clearFilters)
            if !viewModel.merchants.isEmpty {
                SearchMerchantsStrip(merchants: viewModel.merchants, onChoose: chooseMerchant)
            }
            if viewModel.hasSelection {
                SearchSelectionBar(selectionText: viewModel.selectionText, total: viewModel.matchingCount,
                                   offersAllMatching: viewModel.offersSelectAllMatching, isTooMany: viewModel.matchingIsTooMany,
                                   isWorking: viewModel.isWorking, onSelectAllMatching: selectAllMatching,
                                   onEdit: editSelected, onDelete: requestDelete, onClear: clearSelection)
            }
            if viewModel.loadFailed {
                LoadFailedView(message: viewModel.errorMessage ?? String(localized: "search.error.load"), onRetry: retry)
            } else if !viewModel.hasSearched {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if !viewModel.hasResults {
                ContentUnavailableView.search(text: query)
            } else {
                HStack {
                    Toggle("search.selectPage", isOn: pageSelected)
                    Spacer()
                    Text("search.total \(viewModel.matchingCount)").foregroundStyle(.secondary)
                }
                SearchResultsTable(entries: viewModel.entries, query: viewModel.filter.query,
                                   sort: viewModel.sort, onSort: sort,
                                   categoryName: viewModel.categoryName, isSelected: viewModel.isSelected,
                                   onSelect: select, onEdit: edit)
                if viewModel.nextCursor != nil {
                    Button("search.loadMore", action: loadMore).disabled(viewModel.isLoading)
                }
            }
        }
        .padding(16)
        .navigationTitle(Text("sidebar.search"))
        .searchable(text: $query, placement: .toolbar, prompt: Text("search.prompt"))
        .searchFocused($searchFocused)
        .toolbar {
            ToolbarItem {
                Button("search.history.title", systemImage: "clock.arrow.circlepath") { showsHistory = true }
                    .popover(isPresented: $showsHistory) {
                        EditHistoryPopover(history: viewModel.history, canUndo: viewModel.canUndo, canRedo: viewModel.canRedo,
                                           onUndo: undo, onRedo: redo)
                    }
            }
        }
        .task(load)
        .task(id: query, debounceQuery)
        .onChange(of: viewModel.filter.query, syncQuery)
        .onChange(of: viewModel.wantsFocus, initial: true, focusRequested)
        .sheet(item: $viewModel.expenseEditor) { editor in
            ExpenseEditorView(viewModel: editor, onSave: saveExpenseEditor, onCancel: closeEditors)
        }
        .sheet(item: $viewModel.incomeEditor) { editor in
            IncomeEditorView(viewModel: editor, onSave: saveIncomeEditor, onCancel: closeEditors)
        }
        .modifier(SearchEditing(viewModel: viewModel))
    }
}
