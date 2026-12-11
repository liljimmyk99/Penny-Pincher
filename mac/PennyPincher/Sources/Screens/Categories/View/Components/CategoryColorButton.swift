import SwiftUI

/// A category's colour: a swatch that opens the palette. Saving's swatch is
/// fixed, since Saving always uses its own colour in charts.
struct CategoryColorButton: View {
    let swatch: RowSwatch
    let label: String
    @Binding var isPresented: Bool
    let onOpen: () -> Void
    let onPick: (String?) -> Void

    var body: some View {
        switch swatch {
        case .saving:
            CategorySwatch(color: .saving)
                .frame(width: 22, height: 22)
                .help(Text("categories.color.savingHelp"))
                .accessibilityElement()
                .accessibilityLabel(Text(label))
        case .color(let hex):
            Button(action: onOpen) {
                CategorySwatch(color: hex.flatMap { Color(hex: $0) })
                    .frame(width: 22, height: 22)
                    .contentShape(.rect)
            }
            .buttonStyle(.borderless)
            .help(Text("categories.color.help"))
            .accessibilityLabel(Text(label))
            .popover(isPresented: $isPresented, arrowEdge: .bottom) {
                CategoryColorPalette(selected: hex, onPick: onPick)
            }
        }
    }
}
