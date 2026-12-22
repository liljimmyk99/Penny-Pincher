import SwiftUI

/// The filters behind the Filters button: category and refunds only on Transactions, source on
/// Incomes, and the amount range on every tab.
struct SearchFiltersPopover: View {
    let filter: SearchFilter
    let categories: [ExpenseCategory]
    let sources: [IncomeSource]
    let labels: [SpendingLabel]
    @Binding var category: String?
    @Binding var source: String?
    @Binding var refunds: Bool
    @Binding var label: String?
    let onChange: (SearchFilter) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            switch filter.kind {
            case .expense:
                Picker("search.filter.category", selection: $category) {
                    Text("search.filter.anyCategory").tag(String?.none)
                    ForEach(categories) { Text($0.name).tag(String?.some($0.id)) }
                }
                if !labels.isEmpty {
                    Picker("labels.filter", selection: $label) {
                        Text("labels.filter.any").tag(String?.none)
                        ForEach(labels) { Text($0.name).tag(String?.some($0.id)) }
                    }
                }
                Toggle("search.filter.refunds", isOn: $refunds)
            case .income:
                Picker("search.filter.source", selection: $source) {
                    Text("search.filter.anySource").tag(String?.none)
                    ForEach(sources) { Text($0.name).tag(String?.some($0.id)) }
                }
            case nil:
                Text("search.filter.pickTab")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Divider()
            SearchAmountFilter(filter: filter, onChange: onChange)
        }
        .padding()
        .frame(width: 300)
    }
}
