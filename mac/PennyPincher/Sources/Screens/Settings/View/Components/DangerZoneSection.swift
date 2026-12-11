import SwiftUI

/// Settings › Data › Danger zone: "Delete all data", behind a typed DELETE.
struct DangerZoneSection: View {
    let onDeleteAll: () -> Void

    var body: some View {
        Section {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("settings.data.deleteAll")
                        .fontWeight(.semibold)
                    Text("settings.data.deleteAll.detail")
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Button("settings.data.deleteAll.button", role: .destructive, action: onDeleteAll)
                    .tint(.red)
            }
        } header: {
            Label("settings.data.danger", systemImage: "exclamationmark.triangle.fill")
                .foregroundStyle(.red)
        } footer: {
            Text("settings.data.danger.footer")
                .foregroundStyle(.secondary)
        }
    }
}
