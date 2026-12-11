import SwiftUI

/// Settings › Data: export, import, import history and the danger zone.
struct DataSectionView: View {
    @Bindable var viewModel: DataSettingsViewModel
    @Environment(\.openWindow) var openWindow

    var body: some View {
        Form {
            if let message = viewModel.importMessage ?? viewModel.statusMessage {
                NoticeBanner(message: message, isError: viewModel.importMessageIsError, onDismiss: dismissMessages)
            }
            ExportSettingsSection(exporter: viewModel.exporter, onExport: export)
            ImportSettingsSection(isBusy: viewModel.importer.isBusy, onDownloadTemplate: downloadTemplate,
                                  onOpenImport: openImport)
            ImportHistorySettingsSection(history: viewModel.history, phase: viewModel.historyPhase,
                                         isBusy: viewModel.importer.isBusy, onUndo: askUndo, onRetry: retry)
            DangerZoneSection(onDeleteAll: requestDeleteAll)
        }
        .formStyle(.grouped)
        .task(load)
        .confirmationDialog("import.undo.title", isPresented: undoPresented,
                            presenting: viewModel.importer.undoCandidate) { _ in
            Button("import.undo.confirm", role: .destructive, action: confirmUndo)
        } message: { summary in
            Text("import.undo.message \(summary.fileName) \(summary.entriesImported)")
        }
        .sheet(isPresented: $viewModel.showsDeleteAll) {
            DeleteAllDataSheet(text: $viewModel.deleteConfirmText, error: viewModel.deleteError,
                               isDeleting: viewModel.isDeleting, canDelete: viewModel.canDeleteAll,
                               onEdited: confirmEdited, onDelete: deleteAll, onCancel: cancelDeleteAll)
                .interactiveDismissDisabled(viewModel.isDeleting)
        }
    }
}
