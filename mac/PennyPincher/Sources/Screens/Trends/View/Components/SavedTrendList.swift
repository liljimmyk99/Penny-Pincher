import SwiftUI

/// The saved trends, each with what it matches, its measure and a sparkline;
/// a row's context menu edits or deletes it.
struct SavedTrendList: View {
    let rows: [SavedTrendRow]
    @Binding var selection: String?
    let onEdit: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        List(rows, selection: $selection) { row in
            SavedTrendRowView(row: row)
                .contextMenu {
                    SavedTrendActions(id: row.id, onEdit: onEdit, onDelete: onDelete)
                }
        }
        .listStyle(.sidebar)
        .accessibilityLabel(Text("trends.list.title"))
    }
}
