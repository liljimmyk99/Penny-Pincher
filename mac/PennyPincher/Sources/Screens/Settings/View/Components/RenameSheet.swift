import SwiftUI

/// Rename one item (a merchant or a template): Return saves, Escape cancels.
struct RenameSheet: View {
    let title: String
    let fieldLabel: LocalizedStringKey
    @Binding var text: String
    let error: String?
    let isSaving: Bool
    let onEdited: () -> Void
    let onSave: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title)
                .font(.title3.weight(.semibold))
            TextField(fieldLabel, text: $text)
                .textFieldStyle(.roundedBorder)
                .onSubmit(onSave)
                .onChange(of: text, onEdited)
            FieldError(message: error)
            SheetButtons(isSaving: isSaving, canSave: true, saveTitle: "common.save", onSave: onSave, onCancel: onCancel)
        }
        .padding(20)
        .frame(width: 400)
    }
}
