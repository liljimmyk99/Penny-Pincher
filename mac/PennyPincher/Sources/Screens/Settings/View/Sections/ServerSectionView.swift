import SwiftUI

/// Settings › Server: the address (changing it signs out), connection status and versions.
struct ServerSectionView: View {
    @Bindable var viewModel: ServerSettingsViewModel

    var body: some View {
        Form {
            Section {
                TextField("settings.server.url", text: $viewModel.address, prompt: Text(verbatim: "https://"))
                    .textContentType(.URL)
                    .onChange(of: viewModel.address, addressEdited)
                    .onSubmit(save)
                FieldError(message: viewModel.addressError)
                HStack {
                    ServerStatusPill(status: viewModel.status)
                    Spacer()
                    Button("settings.server.test", action: test)
                        .disabled(viewModel.isChecking)
                    Button("settings.server.revert", action: revert)
                        .disabled(!viewModel.hasChanges)
                    Button("settings.server.save", action: save)
                        .disabled(!viewModel.canSave)
                }
            } header: {
                Text("settings.server.connection")
            } footer: {
                Text("settings.server.footer")
                    .foregroundStyle(.secondary)
            }
            Section("settings.server.versions") {
                LabeledContent("settings.server.appVersion", value: viewModel.appVersion)
                LabeledContent("settings.server.apiVersion", value: viewModel.apiVersion)
            }
        }
        .formStyle(.grouped)
        .confirmationDialog("settings.server.confirm.title", isPresented: $viewModel.confirmsChange) {
            Button("settings.server.confirm.button", role: .destructive, action: confirm)
            Button("common.cancel", role: .cancel, action: cancel)
        } message: {
            Text(viewModel.confirmMessage)
        }
    }
}
