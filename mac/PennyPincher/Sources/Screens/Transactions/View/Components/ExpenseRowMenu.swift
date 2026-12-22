import SwiftUI

/// The expense table's context menu for the selected rows.
struct ExpenseRowMenu: View {
    let ids: Set<String>
    let rows: [TransactionRow]
    let onEdit: (String) -> Void
    let onConfirm: (String) -> Void
    let onLink: (String) -> Void
    let onDelete: (String) -> Void
    let labels: [SpendingLabel]
    let onLabels: (String, [String]) -> Void

    var body: some View {
        if ids.count == 1, let id = ids.first, let row = rows.first(where: { $0.id == id }) {
            Button("transactions.menu.edit") { onEdit(id) }
            if row.isUnconfirmed {
                Button("transactions.confirm") { onConfirm(id) }
            }
            if row.canLink {
                Button("transactions.link") { onLink(id) }
            }
            if !row.isRefund && !labels.isEmpty {
                Menu("labels.title") {
                    LabelToggles(labels: labels, selected: row.labelIDs) { onLabels(id, $0) }
                }
            }
            Divider()
            Button("transactions.menu.delete", role: .destructive) { onDelete(id) }
        }
    }
}
