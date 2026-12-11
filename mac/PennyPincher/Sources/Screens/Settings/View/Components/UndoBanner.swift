import SwiftUI

/// "Template deleted" with Undo: a delete that is undone instead of confirmed.
struct UndoBanner: View {
    let message: String
    let onUndo: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: "trash")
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
    }
}
