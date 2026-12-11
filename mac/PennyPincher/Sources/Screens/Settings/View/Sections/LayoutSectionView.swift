import SwiftUI

/// Settings › Layout. There is no theme choice: the app is always dark.
struct LayoutSectionView: View {
    @Bindable var viewModel: LayoutSettingsViewModel

    var body: some View {
        Form {
            Section {
                Toggle("settings.layout.startCollapsed", isOn: $viewModel.startCollapsed)
                FieldError(message: viewModel.errorMessage)
            } footer: {
                Text("settings.layout.startCollapsed.footer")
                    .foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .task(load)
    }
}
