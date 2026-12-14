import SwiftUI

/// Settings › Data: export and the danger zone.
struct DataSectionView: View {
    @Bindable var viewModel: DataSettingsViewModel

    var body: some View {
        Form {
            if let message = viewModel.statusMessage {
                NoticeBanner(message: message, isError: false, onDismiss: dismissMessages)
            }
            ExportSettingsSection(exporter: viewModel.exporter, onExport: export)
            DangerZoneSection(onDeleteAll: requestDeleteAll)
        }
        .formStyle(.grouped)
        .sheet(isPresented: $viewModel.showsDeleteAll) {
            DeleteAllDataSheet(text: $viewModel.deleteConfirmText, error: viewModel.deleteError,
                               isDeleting: viewModel.isDeleting, canDelete: viewModel.canDeleteAll,
                               onEdited: confirmEdited, onDelete: deleteAll, onCancel: cancelDeleteAll)
                .interactiveDismissDisabled(viewModel.isDeleting)
        }
    }
}
