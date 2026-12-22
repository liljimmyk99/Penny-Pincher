import SwiftUI

/// One colour in the palette, with a check on the current one.
struct CategoryColorOption: View {
    let title: Text
    let hex: String?
    let isSelected: Bool
    let onPick: (String?) -> Void

    var body: some View {
        Button(action: pick) {
            HStack(spacing: 6) {
                CategorySwatch(color: hex.flatMap { Color(hex: $0) })
                title
                Spacer(minLength: 4)
                if isSelected {
                    Image(systemName: "checkmark")
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 4)
            .contentShape(.rect)
        }
        .buttonStyle(.borderless)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    /// Click: passes this colour (nil for Automatic) to `onPick`.
    private func pick() { onPick(hex) }
}
