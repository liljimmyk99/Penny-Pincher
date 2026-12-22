import SwiftUI

/// The bulk edit sheet and the delete confirmation of a `SearchViewModel`, for Search and for a
/// merchant's transactions in Settings.
struct SearchEditing: ViewModifier {
    @Bindable var viewModel: SearchViewModel

    /// Adds the confirmation and the sheet to a view.
    /// - Parameter content: The view.
    /// - Returns: The view with both attached.
    func body(content: Content) -> some View {
        content
            .confirmationDialog("search.delete.title", isPresented: deletePresented, presenting: viewModel.pendingDeletion) { pending in
                Button("search.delete.confirm \(pending.summary.count)", role: .destructive) { confirmDelete(pending) }
            } message: { pending in
                Text(pending.message)
            }
            .sheet(isPresented: sheetPresented) {
                if let binding = draftBinding {
                    BulkEditSheet(
                        draft: binding, categories: viewModel.categories, sources: viewModel.sources, labels: viewModel.labels,
                        suggestions: viewModel.merchantSuggestions(for: binding.wrappedValue.merchant),
                        createsMerchant: viewModel.createsMerchant(binding.wrappedValue.merchant),
                        datePreview: viewModel.datePreview, preview: viewModel.preview, previewLines: viewModel.previewLines,
                        previewError: viewModel.previewError, isPreviewing: viewModel.isPreviewing,
                        canApply: viewModel.canApplyEdit, onApply: apply, onCancel: viewModel.cancelEdit
                    )
                    .task(id: binding.wrappedValue.changes, previewDraft)
                    .task(id: binding.wrappedValue.merchant, suggestMerchants)
                }
            }
    }

    /// Delete in the dialog: deletes what it asked about.
    /// - Parameter pending: What the dialog showed.
    private func confirmDelete(_ pending: PendingDeletion) { Task { await viewModel.confirmDelete(pending) } }
    /// Apply in the bulk edit sheet: makes the edit.
    private func apply() { Task { await viewModel.applyEdit() } }

    /// Near matches for the typed merchant, once typing pauses.
    @Sendable private func suggestMerchants() async {
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        await viewModel.loadSimilarMerchants(for: viewModel.draft?.merchant ?? "")
    }

    /// The sheet's dry run, 300 ms after the fields settle.
    @Sendable private func previewDraft() async {
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        await viewModel.refreshPreview()
    }

    private var sheetPresented: Binding<Bool> {
        Binding(get: { viewModel.draft != nil }, set: { if !$0 { viewModel.cancelEdit() } })
    }

    private var deletePresented: Binding<Bool> {
        Binding(get: { viewModel.pendingDeletion != nil }, set: { if !$0 { viewModel.cancelDelete() } })
    }

    private var draftBinding: Binding<BulkEditDraft>? {
        guard viewModel.draft != nil else { return nil }
        return Binding(get: { viewModel.draft ?? BulkEditDraft(scope: .expenses) }, set: { viewModel.draft = $0 })
    }
}
