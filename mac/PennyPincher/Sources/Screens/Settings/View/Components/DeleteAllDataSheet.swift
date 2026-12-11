import SwiftUI

/// The danger zone's confirmation: Delete everything works only once `DELETE` is typed.
struct DeleteAllDataSheet: View {
    @Binding var text: String
    let error: String?
    let isDeleting: Bool
    let canDelete: Bool
    let onEdited: () -> Void
    let onDelete: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("settings.data.deleteAll.title", systemImage: "exclamationmark.triangle.fill")
                .font(.title3.weight(.semibold))
                .foregroundStyle(.red)
            Text("settings.data.deleteAll.message")
                .fixedSize(horizontal: false, vertical: true)
            Text("settings.data.deleteAll.typeLabel")
                .font(.callout)
            TextField("settings.data.deleteAll.field", text: $text)
                .textFieldStyle(.roundedBorder)
                .autocorrectionDisabled()
                .onSubmit(onDelete)
                .onChange(of: text, onEdited)
            FieldError(message: error)
            HStack {
                Spacer()
                if isDeleting {
                    ProgressView().controlSize(.small)
                }
                Button("common.cancel", action: onCancel)
                    .keyboardShortcut(.cancelAction)
                    .disabled(isDeleting)
                Button("settings.data.deleteAll.confirm", role: .destructive, action: onDelete)
                    .tint(.red)
                    .buttonStyle(.borderedProminent)
                    .disabled(!canDelete)
            }
        }
        .padding(20)
        .frame(width: 440)
    }
}
