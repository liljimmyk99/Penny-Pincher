import SwiftUI

/// One category of a split trend: a colour swatch, its name, total and sparkline.
struct TrendCategoryRowView: View {
    let row: TrendCategoryRow

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(row.color)
                .frame(width: 8, height: 8)
            Text(row.name)
            Spacer(minLength: 8)
            Text(row.totalText)
                .monospacedDigit()
            TrendSparkline(values: row.values, color: row.color)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.accessibilityLabel)
    }
}
