import SwiftUI

/// A split trend's categories over its range: ranked horizontal bars, then a
/// row per category with its total and sparkline.
struct TrendSplitSection: View {
    let title: String
    let bars: [RankedBarItem]
    let rows: [TrendCategoryRow]
    let highlightedID: String?
    let onSelect: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.headline)
            if rows.isEmpty {
                Text("trends.split.empty")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            } else {
                RankedBarsChart(items: bars, highlightedID: highlightedID, onSelect: onSelect)
                    .accessibilityLabel(Text(title))
                ForEach(rows) { row in
                    TrendCategoryRowView(row: row)
                    Divider()
                }
            }
        }
    }
}
