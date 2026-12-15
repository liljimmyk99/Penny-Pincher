import SwiftUI

/// One popover action, with its keyboard shortcut shown on the right like a menu item.
struct MenuBarActionButton: View {
    let title: LocalizedStringKey
    let key: KeyEquivalent
    let keyLabel: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Text(title)
                Spacer()
                Text(verbatim: keyLabel)
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 12)
            .frame(height: 30)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .keyboardShortcut(key, modifiers: .command)
    }
}
