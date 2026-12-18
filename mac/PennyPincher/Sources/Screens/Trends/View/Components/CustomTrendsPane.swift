import SwiftUI

/// Custom trends: the saved trends on the left and the selected one on the right.
struct CustomTrendsPane: View {
    @Bindable var viewModel: CustomTrendsViewModel
    let onRetry: () -> Void
    let onRetryTrend: () -> Void
    let onSelectMonth: (String) -> Void
    let onClearMonth: () -> Void
    let onOpenTransactions: () -> Void
    let onHighlightCategory: (String) -> Void
    let onNewTrend: () -> Void
    let onSaveNewTrend: () -> Void
    let onCancelNewTrend: () -> Void
    let onEditTrend: (String) -> Void
    let onDeleteTrend: (String) -> Void
    let onConfirmDelete: () -> Void
    let onCancelDelete: () -> Void

    var body: some View {
        Group {
            if let message = viewModel.phase.errorMessage {
                LoadFailedView(message: message, onRetry: onRetry)
            } else if viewModel.phase == .loading {
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if viewModel.isEmpty {
                TrendsEmptyView(onNewTrend: onNewTrend)
            } else {
                HStack(spacing: 0) {
                    SavedTrendList(rows: viewModel.rows, selection: $viewModel.selectedID,
                                   onEdit: onEditTrend, onDelete: onDeleteTrend)
                        .frame(width: 280)
                    Divider()
                    TrendDetailPane(viewModel: viewModel, onRetry: onRetryTrend, onSelectMonth: onSelectMonth,
                                    onClearMonth: onClearMonth, onOpenTransactions: onOpenTransactions,
                                    onHighlightCategory: onHighlightCategory, onEdit: onEditTrend,
                                    onDelete: onDeleteTrend)
                }
            }
        }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("trends.new", systemImage: "plus", action: onNewTrend)
                    .help(Text("trends.new.help"))
                    .disabled(!viewModel.canCreate)
            }
        }
        .sheet(item: $viewModel.newTrend) { editor in
            NewTrendSheet(viewModel: editor, onSave: onSaveNewTrend, onCancel: onCancelNewTrend)
        }
        .confirmationDialog(viewModel.deleteTitle, isPresented: $viewModel.confirmsDelete, titleVisibility: .visible) {
            Button("trends.delete.confirm", role: .destructive, action: onConfirmDelete)
            Button("common.cancel", role: .cancel, action: onCancelDelete)
        } message: {
            Text("trends.delete.message")
        }
        .alert("trends.delete.failed", isPresented: $viewModel.showsActionError, actions: {}) {
            Text(viewModel.actionError ?? "")
        }
    }
}
