import SwiftUI

/// Settings › Data › Export: Excel or CSV, then a save panel.
struct ExportSettingsSection: View {
    @Bindable var exporter: ExportViewModel
    let onExport: () -> Void

    var body: some View {
        Section {
            Picker("export.format", selection: $exporter.format) {
                ForEach(exporter.formats) { format in
                    Text(format.title).tag(format)
                }
            }
            .pickerStyle(.radioGroup)
            FieldError(message: exporter.errorMessage)
            HStack {
                Spacer()
                if exporter.isWorking {
                    ProgressView().controlSize(.small)
                }
                Button("export.button", systemImage: "square.and.arrow.up", action: onExport)
                    .disabled(exporter.isWorking)
            }
        } header: {
            Text("settings.data.export")
        } footer: {
            Text("export.detail")
                .foregroundStyle(.secondary)
        }
    }
}
