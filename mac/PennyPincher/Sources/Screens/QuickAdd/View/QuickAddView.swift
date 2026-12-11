import SwiftUI

/// The menu bar quick add, also shown in a floating panel by the global shortcut.
struct QuickAddView: View {
    @Bindable var viewModel: QuickAddViewModel
    @FocusState var focus: ExpenseField?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            QuickAddHeader()
            if !viewModel.isSignedIn {
                QuickAddSignedOutView()
            } else if let message = viewModel.phase.errorMessage {
                LoadFailedView(message: message, onRetry: retry)
            } else {
                QuickAddForm(viewModel: viewModel, focus: $focus)
                    .disabled(viewModel.phase != .loaded)
                    .onSubmit(save)
                QuickAddFooter(
                    status: viewModel.statusMessage,
                    error: viewModel.errorMessage,
                    isSaving: viewModel.isSaving,
                    canSave: viewModel.canSave,
                    onSave: save
                )
            }
        }
        .padding(16)
        .frame(width: 360)
        .task(appeared)
        .onChange(of: viewModel.focusRequest, focusMerchant)
    }
}
