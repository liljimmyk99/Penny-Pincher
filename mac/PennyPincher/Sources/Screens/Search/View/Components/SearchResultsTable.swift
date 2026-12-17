import SwiftUI

/// The results: checkbox, date, merchant or source (matches marked), category, amount, note, badges and Edit.
struct SearchResultsTable: View {
    let entries: [SearchEntry]
    let query: String
    let sort: SearchSort
    let onSort: ([SearchSort]) -> Void
    let categoryName: (SearchEntry) -> String
    let isSelected: (SearchEntry) -> Bool
    let onSelect: (SearchEntry, Bool) -> Void
    let onEdit: (SearchEntry) -> Void

    var body: some View {
        Table(entries, sortOrder: Binding(get: { [sort] }, set: onSort)) {
            TableColumn("") { entry in
                Toggle(isOn: Binding(get: { isSelected(entry) }, set: { onSelect(entry, $0) })) {
                    Text("search.row.select \(entry.accessibilityName)")
                }
                .labelsHidden()
                .accessibilityLabel(Text("search.row.select \(entry.accessibilityName)"))
            }
            .width(24)
            TableColumn("search.col.date", sortUsing: SearchSort(.date)) { entry in
                Text(entry.dateText).monospacedDigit()
            }
            .width(min: 60, ideal: 70)
            TableColumn("search.col.what", sortUsing: SearchSort(.name)) { entry in
                HighlightedText(text: entry.whoText, query: query)
            }
            TableColumn("search.col.category", sortUsing: SearchSort(.category)) { entry in
                Text(categoryName(entry)).foregroundStyle(.secondary)
            }
            TableColumn("search.col.amount", sortUsing: SearchSort(.amount)) { entry in
                VStack(alignment: .trailing, spacing: 0) {
                    Text(entry.amountText)
                        .monospacedDigit()
                        .foregroundStyle(entry.isRefund ? Color.refund : (entry.kind == .income ? Color.income : Color.primary))
                    if let gross = entry.grossText {
                        Text(gross).font(.caption).foregroundStyle(.secondary).monospacedDigit()
                    }
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .width(min: 80, ideal: 100)
            TableColumn("search.col.note", sortUsing: SearchSort(.note)) { entry in
                HighlightedText(text: entry.note, query: query).foregroundStyle(.secondary).lineLimit(1)
            }
            TableColumn("search.col.status") { entry in
                SearchEntryBadges(entry: entry)
            }
            .width(min: 120, ideal: 170)
            TableColumn("") { entry in
                Button("search.row.edit", systemImage: "pencil") { onEdit(entry) }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .accessibilityLabel(Text("search.row.editNamed \(entry.accessibilityName)"))
            }
            .width(30)
        }
        .frame(minHeight: 200)
    }
}
