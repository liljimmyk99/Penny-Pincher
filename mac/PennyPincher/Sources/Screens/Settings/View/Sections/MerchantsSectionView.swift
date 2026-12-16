import SwiftUI

/// Settings › Merchants: search, entry counts, rename, merge two or more,
/// and delete one nothing uses.
struct MerchantsSectionView: View {
    @Bindable var viewModel: MerchantsSettingsViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            MerchantsToolbar(selectedText: viewModel.selectedText, mergeTitle: viewModel.mergeButtonTitle,
                             canMerge: viewModel.canMerge, canRename: viewModel.canRenameSelection,
                             onRename: renameSelected, onMerge: beginMerge)
            if let message = viewModel.errorMessage ?? viewModel.statusMessage {
                NoticeBanner(message: message, isError: viewModel.errorMessage != nil, onDismiss: dismissMessages)
            }
            if let undo = viewModel.mergeUndo {
                UndoBanner(message: undo.message, systemImage: "arrow.triangle.merge", onUndo: undoMerge,
                           onDismiss: dismissMergeUndo)
            }
            if !viewModel.suggestions.isEmpty && viewModel.phase == .loaded {
                MerchantSuggestionsCard(suggestions: viewModel.suggestions, isDisabled: viewModel.isWorking,
                                        onMerge: merge, onDismiss: dismissSuggestion)
            }
            if let message = viewModel.phase.errorMessage {
                LoadFailedView(message: message, onRetry: retry)
            } else if viewModel.phase == .loading {
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if viewModel.isEmpty {
                ContentUnavailableView("merchants.empty.title", systemImage: "storefront",
                                       description: Text("merchants.empty.detail"))
            } else if viewModel.noMatches {
                ContentUnavailableView.search(text: viewModel.loadedSearch ?? "")
            } else {
                MerchantsTable(merchants: viewModel.merchants, selection: $viewModel.selection, onRename: rename,
                               onDelete: requestDelete)
            }
        }
        .padding(16)
        .searchable(text: $viewModel.search, placement: .toolbar, prompt: Text("merchants.search"))
        .task(id: viewModel.search, searchChanged)
        .sheet(isPresented: $viewModel.showsRename) {
            RenameSheet(title: viewModel.renameTitle, fieldLabel: "merchants.rename.label", text: $viewModel.renameText,
                        error: viewModel.renameError, isSaving: viewModel.isWorking, onEdited: renameEdited,
                        onSave: commitRename, onCancel: cancelRename)
        }
        .sheet(isPresented: $viewModel.showsMerge) {
            MergeMerchantsSheet(viewModel: viewModel, onMerge: confirmMerge, onCancel: cancelMerge)
        }
        .confirmationDialog(viewModel.deleteTitle, isPresented: $viewModel.showsDelete, titleVisibility: .visible) {
            Button("merchants.delete.confirm", role: .destructive, action: confirmDelete)
            Button("common.cancel", role: .cancel, action: cancelDelete)
        } message: {
            Text(viewModel.deleteMessage)
        }
    }
}
