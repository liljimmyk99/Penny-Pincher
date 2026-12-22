import SwiftUI

/// Cancel (Escape) and the sheet's default action (Return, or ⌘↩).
struct SheetButtons: View {
    let isSaving: Bool
    let canSave: Bool
    let saveTitle: LocalizedStringKey
    let onSave: () -> Void
    let onCancel: () -> Void

    var body: some View {
        HStack {
            Spacer()
            if isSaving {
                ProgressView().controlSize(.small)
            }
            Button("common.cancel", action: onCancel)
                .keyboardShortcut(.cancelAction)
            Button(saveTitle, action: onSave)
                .keyboardShortcut(.defaultAction)
                .disabled(isSaving || !canSave)
        }
        // A button takes one shortcut, so ⌘↩ has an unseen twin.
        .background {
            Button(saveTitle, action: onSave)
                .keyboardShortcut(.return, modifiers: .command)
                .disabled(isSaving || !canSave)
                .opacity(0)
                .accessibilityHidden(true)
        }
    }
}
