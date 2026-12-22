import SwiftUI

/// Transactions: income table, refund tiles, category filters and the
/// sortable expense table, with edit, delete, confirm and Link… sheets.
struct TransactionsView: View {
    @Bindable var viewModel: TransactionsViewModel
    /// Height of everything above the expense table.
    @State var headerHeight: CGFloat = 0

    var body: some View {
        Group {
            if let message = viewModel.phase.errorMessage {
                LoadFailedView(message: message, onRetry: retry)
            } else if viewModel.phase == .loading {
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                // The page scrolls, so the expense table keeps a usable height in a small window.
                GeometryReader { page in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            VStack(alignment: .leading, spacing: 12) {
                                if let message = viewModel.noticeMessage {
                                    NoticeBanner(message: message, isError: viewModel.noticeIsError,
                                                 onDismiss: dismissMessages)
                                }
                                if viewModel.showsBanner {
                                    UnconfirmedBanner(text: viewModel.bannerText,
                                                      hasUnconfirmed: viewModel.unconfirmedCount > 0,
                                                      isWorking: viewModel.isWorking || viewModel.templates.isWorking,
                                                      isReviewing: viewModel.showUnconfirmedOnly,
                                                      canUndo: viewModel.templates.undoableApply != nil,
                                                      onReview: review, onUndo: undoApply, onConfirmAll: confirmAll)
                                }
                                if !viewModel.showsNewMonthOffer {
                                    if !viewModel.incomeRows.isEmpty {
                                        IncomeTable(rows: viewModel.incomeRows, selection: $viewModel.incomeSelection,
                                                    sortOrder: $viewModel.incomeSortOrder,
                                                    onEdit: editIncome, onConfirm: confirmIncome, onDelete: deleteIncome,
                                                    onPrimary: editIncomeSelection)
                                            .frame(height: incomeTableHeight)
                                        IncomeTotalRow(total: viewModel.incomeTotal)
                                    }
                                    if let tiles = viewModel.refundTiles {
                                        RefundTilesView(tiles: tiles)
                                    }
                                    TransactionFilters(chips: viewModel.categoryChips,
                                                       isAllSelected: viewModel.categoryFilter == nil,
                                                       onAll: showAllCategories,
                                                       onToggle: toggleCategory)
                                }
                            }
                            .onGeometryChange(for: CGFloat.self, of: \.size.height, action: headerResized)
                            if viewModel.showsNewMonthOffer {
                                NewMonthOffer(viewModel: viewModel.templates, onSelect: selectTemplate,
                                              onCopy: copyTemplate, onStartBlank: startBlank)
                                    .frame(minHeight: remainingHeight(of: page.size.height))
                            } else {
                                ExpenseTable(rows: viewModel.rows, selection: $viewModel.selection,
                                             sortOrder: $viewModel.sortOrder, onEdit: editExpense,
                                             onConfirm: confirmExpense, onLink: linkRefund, onDelete: deleteExpense,
                                             onShowOriginal: showOriginal, onPrimary: editExpenseSelection,
                                             onDeleteSelection: deleteSelection,
                                             labels: viewModel.labels, onLabels: setLabels)
                                    .frame(height: remainingHeight(of: page.size.height))
                                    .overlay {
                                        if viewModel.rows.isEmpty {
                                            NoMatchView(message: viewModel.emptyMessage,
                                                        searchText: viewModel.searchAllMonthsText,
                                                        onSearchAll: searchAllMonths)
                                        }
                                    }
                            }
                        }
                        .padding(16)
                    }
                }
            }
        }
        .navigationTitle(Text("sidebar.transactions"))
        .searchable(text: $viewModel.search, prompt: Text("transactions.search"))
        .toolbar {
            ToolbarItem(placement: .navigation) {
                MonthSwitcher(month: viewModel.month, onPrevious: previousMonth, onNext: nextMonth)
            }
            if viewModel.hasRefunds {
                ToolbarItem {
                    RefundFilterPicker(refundFilter: $viewModel.refundFilter)
                }
            }
            if !viewModel.labels.isEmpty {
                ToolbarItem {
                    Picker("labels.filter", selection: $viewModel.labelFilter) {
                        Text("labels.filter.any").tag(String?.none)
                        ForEach(viewModel.labels) { Text($0.name).tag(String?.some($0.id)) }
                    }
                }
            }
            ToolbarItem {
                ApplyTemplateMenu(templates: viewModel.templates.templates, isDisabled: !viewModel.canEdit,
                                  onApply: applyTemplate)
            }
        }
        .task(load)
        .onChange(of: viewModel.month.month, monthChanged)
        .sheet(item: $viewModel.expenseEditor) { editor in
            ExpenseEditorView(viewModel: editor, onSave: saveExpenseEditor, onCancel: closeSheets)
        }
        .sheet(item: $viewModel.incomeEditor) { editor in
            IncomeEditorView(viewModel: editor, onSave: saveIncomeEditor, onCancel: closeSheets)
        }
        .sheet(item: $viewModel.linker) { linker in
            LinkRefundView(viewModel: linker, onLink: linkSelected, onCancel: closeSheets)
                .task(loadLinker)
        }
        .modifier(ApplyChoiceDialog(request: viewModel.templates.pendingApply, isPresented: applyDialogPresented,
                                    onChoose: chooseApplyMode))
        .modifier(UndoApplyDialog(request: viewModel.templates.pendingUndo, isPresented: undoDialogPresented,
                                  onConfirm: confirmUndo))
        .confirmationDialog(
            viewModel.pendingDelete?.title ?? "",
            isPresented: deleteDialogPresented,
            titleVisibility: .visible,
            presenting: viewModel.pendingDelete
        ) { _ in
            Button("transactions.menu.deleteConfirm", role: .destructive, action: confirmDelete)
            Button("common.cancel", role: .cancel, action: cancelDelete)
        } message: { request in
            Text(request.message)
        }
    }
}
