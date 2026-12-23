import SwiftUI

/// After an edit: what changed, with Undo while it is still the newest edit.
struct AppliedEditBanner: View {
    let message: String
    let canUndo: Bool
    let onUndo: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.income).accessibilityHidden(true)
            Text(message).frame(maxWidth: .infinity, alignment: .leading)
            if canUndo { Button("search.banner.undo", action: onUndo) }
            Button("common.dismiss", systemImage: "xmark", action: onDismiss).labelStyle(.iconOnly).buttonStyle(.borderless)
        }
        .padding(10)
        .background(.quaternary, in: .rect(cornerRadius: 8))
        .accessibilityElement(children: .contain)
        .announced(message)
    }
}
