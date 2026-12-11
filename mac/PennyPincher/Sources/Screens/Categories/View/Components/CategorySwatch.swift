import SwiftUI

/// A small rounded square in a category's colour; dashed when it has none (automatic).
struct CategorySwatch: View {
    let color: Color?

    var body: some View {
        RoundedRectangle(cornerRadius: 4)
            .fill(color ?? .clear)
            .overlay {
                if color == nil {
                    RoundedRectangle(cornerRadius: 4)
                        .strokeBorder(.secondary, style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
                }
            }
            .frame(width: 14, height: 14)
            .accessibilityHidden(true)
    }
}
