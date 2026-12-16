import SwiftUI

/// Settings › Templates: the list, rename, set default, and delete with Undo.
struct TemplatesSectionView: View {
    @Bindable var viewModel: TemplatesSettingsViewModel
    @Environment(\.openWindow) var openWindow

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Text("settings.templates.intro")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button("settings.templates.openEditor", systemImage: "square.and.pencil", action: openEditor)
            }
            if let message = viewModel.deletedMessage {
                UndoBanner(message: message, onUndo: undoDelete, onDismiss: dismissDeleted)
            }
            if let message = viewModel.errorMessage ?? viewModel.statusMessage {
                NoticeBanner(message: message, isError: viewModel.errorMessage != nil, onDismiss: dismissMessages)
            }
            if let message = viewModel.phase.errorMessage {
                LoadFailedView(message: message, onRetry: retry)
            } else if viewModel.phase == .loading {
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if viewModel.isEmpty {
                ContentUnavailableView {
                    Label("settings.templates.empty.title", systemImage: "doc.on.doc")
                } description: {
                    Text("settings.templates.empty.detail")
                } actions: {
                    Button("settings.templates.openEditor", action: openEditor)
                }
            } else {
                TemplatesSettingsTable(rows: viewModel.rows, isBusy: viewModel.isWorking, onSetDefault: setDefault,
                                       onRename: rename, onDuplicate: duplicate, onDelete: delete)
            }
        }
        .padding(16)
        .task(load)
        .sheet(isPresented: $viewModel.showsRename) {
            RenameSheet(title: viewModel.renameTitle, fieldLabel: "settings.templates.rename.label",
                        text: $viewModel.renameText, error: viewModel.renameError, isSaving: viewModel.isWorking,
                        onEdited: renameEdited, onSave: commitRename, onCancel: cancelRename)
        }
    }
}
