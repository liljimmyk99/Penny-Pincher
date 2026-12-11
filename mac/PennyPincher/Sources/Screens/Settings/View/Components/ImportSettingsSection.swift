import SwiftUI

/// Settings › Data › Import: the template, and the way into the Import screen.
struct ImportSettingsSection: View {
    let isBusy: Bool
    let onDownloadTemplate: () -> Void
    let onOpenImport: () -> Void

    var body: some View {
        Section {
            Label("settings.data.import.step1", systemImage: "1.circle")
            Label("settings.data.import.step2", systemImage: "2.circle")
            HStack {
                Spacer()
                Button("import.template.download", systemImage: "arrow.down.circle", action: onDownloadTemplate)
                    .disabled(isBusy)
                Button("settings.data.import.open", systemImage: "square.and.arrow.down", action: onOpenImport)
                    .buttonStyle(.borderedProminent)
            }
        } header: {
            Text("settings.data.import")
        } footer: {
            Text("settings.data.import.footer")
                .foregroundStyle(.secondary)
        }
    }
}
