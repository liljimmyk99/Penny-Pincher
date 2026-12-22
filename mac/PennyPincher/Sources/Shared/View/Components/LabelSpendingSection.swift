import Charts
import SwiftUI

/// What the user marked with a label: its total, a bar per month (Yearly) and its categories.
struct LabelSpendingSection: View {
    let items: [LabelSpending]
    /// The label shown; nil or unknown shows the first.
    @Binding var selection: String?
    /// Opens the label's transactions; nil hides the button.
    var onViewTransactions: ((String) -> Void)?

    var body: some View {
        if let item = items.first(where: { $0.id == selection }) ?? items.first {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("labels.spending.title")
                        .font(.headline)
                    Spacer()
                    if items.count > 1 {
                        Picker("labels.title", selection: Binding(get: { item.id }, set: { selection = $0 })) {
                            ForEach(items) { Text($0.name).tag($0.id) }
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                        .fixedSize()
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(item.name)
                    Text(item.totalText)
                        .font(.title2.weight(.bold))
                        .monospacedDigit()
                    if let detail = item.detailText {
                        Text(detail).foregroundStyle(.secondary)
                    }
                    if let change = item.change {
                        ChangeLabel(change: change)
                    }
                }
                if !item.months.isEmpty {
                    Chart(item.months) { month in
                        BarMark(x: .value("chart.month", month.title), y: .value("chart.amount", month.cents))
                            .foregroundStyle(Color.spent)
                            .accessibilityLabel(month.title)
                            .accessibilityValue(Money.format(month.cents))
                    }
                    .chartXScale(domain: item.months.map(\.title))
                    .frame(height: 160)
                }
                if item.categories.isEmpty {
                    Text("labels.spending.empty").foregroundStyle(.secondary)
                } else {
                    RankedBarsChart(items: item.categories, highlightedID: nil, onSelect: { _ in })
                    if let onViewTransactions {
                        Button("labels.spending.view") { onViewTransactions(item.id) }
                            .buttonStyle(.link)
                    }
                }
            }
        }
    }
}
