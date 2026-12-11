import SwiftUI

/// The shortcut recorder: click, then press the shortcut. Esc cancels and
/// Delete clears; the view model handles the keys.
struct ShortcutRecorderField: View {
    let title: String
    let value: String
    let isRecording: Bool
    let canClear: Bool
    let onToggle: () -> Void
    let onClear: () -> Void

    var body: some View {
        HStack(spacing: 6) {
            Button(action: onToggle) {
                Text(title)
                    .monospaced(!isRecording)
                    .frame(minWidth: 130)
            }
            .buttonStyle(.bordered)
            .tint(isRecording ? Color.accentColor : nil)
            .accessibilityLabel(Text("settings.macApp.shortcut"))
            .accessibilityValue(Text(value))
            .accessibilityHint(Text("settings.macApp.shortcut.hint"))
            if canClear {
                Button("settings.macApp.shortcut.clear", systemImage: "xmark.circle.fill", action: onClear)
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .foregroundStyle(.secondary)
            }
        }
    }
}
