import SwiftUI

/// The palette: the eight chart colours and Automatic. Picking one saves it.
struct CategoryColorPalette: View {
    let selected: String?
    let onPick: (String?) -> Void

    private let columns = Array(repeating: GridItem(.fixed(120), spacing: 4, alignment: .leading), count: 3)

    var body: some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 4) {
            ForEach(CategoryColor.all) { option in
                CategoryColorOption(title: Text(option.name), hex: option.hex,
                                    isSelected: selected?.lowercased() == option.hex.lowercased(), onPick: onPick)
            }
            CategoryColorOption(title: Text("categories.color.automatic"), hex: nil, isSelected: selected == nil,
                                onPick: onPick)
        }
        .padding(10)
    }
}
