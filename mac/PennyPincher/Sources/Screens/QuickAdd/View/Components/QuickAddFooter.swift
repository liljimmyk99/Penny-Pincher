import SwiftUI

/// "Saved" or why the save failed, and the Save button (Return).
struct QuickAddFooter: View {
    let status: String?
    let error: String?
    let isSaving: Bool
    let canSave: Bool
    let onSave: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            if let error {
                Label(error, systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(.red)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let status {
                Label(status, systemImage: "checkmark.circle.fill")
                    .foregroundStyle(Color.income)
            }
            Spacer(minLength: 8)
            if isSaving {
                ProgressView().controlSize(.small)
            }
            Button("quickAdd.save", action: onSave)
                .keyboardShortcut(.defaultAction)
                .disabled(!canSave)
        }
        .font(.callout)
    }
}
