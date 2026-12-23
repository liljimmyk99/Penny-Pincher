import SwiftUI

/// "Template deleted", "Category deleted" or a merchant merge, with Undo. It owns ⌘Z, so show only one at a time.
struct UndoBanner: View {
    let message: String
    var systemImage = "trash"
    let onUndo: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: systemImage)
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
            Text(message)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("common.undo", action: onUndo)
                .keyboardShortcut("z", modifiers: .command)
            Button("common.dismiss", systemImage: "xmark", action: onDismiss)
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
        }
        .padding(10)
        .background(Color.secondary.opacity(0.12), in: .rect(cornerRadius: 8))
        .accessibilityElement(children: .contain)
        .announced(message)
    }
}
