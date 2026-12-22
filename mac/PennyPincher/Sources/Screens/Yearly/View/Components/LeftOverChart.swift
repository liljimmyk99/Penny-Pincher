import Charts
import SwiftUI

/// Left over per month as diverging horizontal bars around a zero line: money left goes right,
/// an overspent month goes left in red. Choosing a month opens it.
struct LeftOverChart: View {
    let items: [LeftOverBarItem]
    let onSelect: (String) -> Void

    private var largest: Int { items.map { Int($0.cents.magnitude) }.max() ?? 0 }

    var body: some View {
        Chart {
            RuleMark(x: .value("chart.amount", 0))
                .foregroundStyle(.secondary)
            ForEach(items) { item in
                BarMark(xStart: .value("chart.amount", 0), xEnd: .value("chart.amount", item.cents),
                        y: .value("chart.month", item.label))
                    .foregroundStyle(item.cents < 0 ? Color.red : Color.primary.opacity(0.3))
                    .annotation(position: item.cents < 0 ? .leading : .trailing,
                                alignment: item.cents < 0 ? .trailing : .leading) {
                        Text(item.text)
                            .font(.caption)
                            .monospacedDigit()
                            .foregroundStyle(item.cents < 0 ? Color.red : Color.primary)
                            .fixedSize()
                    }
                    .accessibilityLabel(item.accessibilityLabel)
            }
        }
        .chartXScale(domain: -max(largest * 2, 1)...max(largest * 2, 1))
        .chartYScale(domain: items.map(\.label))
        .chartXAxis(.hidden)
        .chartYAxis {
            AxisMarks(position: .leading) { _ in
                AxisValueLabel()
            }
        }
        .chartOverlay { proxy in
            GeometryReader { geometry in
                Rectangle()
                    .fill(.clear)
                    .contentShape(.rect)
                    .onTapGesture { location in
                        select(at: location, proxy: proxy, geometry: geometry)
                    }
            }
        }
        .frame(height: CGFloat(items.count) * 30 + 16)
    }
}
