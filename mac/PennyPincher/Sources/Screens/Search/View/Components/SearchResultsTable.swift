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
    /// The rows the keyboard is on: ↑ and ↓ move, ⌘A takes all, Return edits, Space checks.
    @State private var highlighted: Set<SearchEntry.ID> = []

    var body: some View {
        Table(entries, selection: $highlighted, sortOrder: Binding(get: { [sort] }, set: onSort)) {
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
        .contextMenu(forSelectionType: SearchEntry.ID.self) { _ in
        } primaryAction: { ids in
            edit(ids)
        }
        .onKeyPress(.space, action: toggleHighlighted)
        .frame(minHeight: 200)
    }

    /// Return or double-click: edits the row when one is highlighted.
    /// - Parameter ids: The highlighted rows.
    private func edit(_ ids: Set<SearchEntry.ID>) {
        if ids.count == 1, let entry = entries.first(where: { ids.contains($0.id) }) { onEdit(entry) }
    }

    /// Space: checks the highlighted rows for bulk edit, or unchecks them when all are checked.
    /// - Returns: Whether there was a highlighted row to act on.
    private func toggleHighlighted() -> SwiftUI.KeyPress.Result {
        let rows = entries.filter { highlighted.contains($0.id) }
        guard !rows.isEmpty else { return .ignored }
        let select = !rows.allSatisfy(isSelected)
        rows.forEach { onSelect($0, select) }
        return .handled
    }
}
