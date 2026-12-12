import SwiftUI

/// The checked rows of the file: checkbox, where it is, its values and its status.
struct ImportRowsTable: View {
    let rows: [ImportReviewRow]
    let isSelected: (ImportReviewRow) -> Bool
    let onSelect: (ImportReviewRow, Bool) -> Void
    let onEdit: (ImportReviewRow) -> Void

    var body: some View {
        Table(rows) {
            TableColumn("") { row in
                Toggle(isOn: Binding(get: { isSelected(row) }, set: { onSelect(row, $0) })) {
                    Text("import.row.select \(row.sheetText)")
                }
                .labelsHidden()
                .accessibilityLabel(Text("import.row.select \(row.sheetText)"))
            }
            .width(24)
            TableColumn("import.col.row") { row in
                Text(row.sheetText).font(.caption)
            }
            .width(min: 90, ideal: 110)
            TableColumn("import.col.date") { row in
                Text(row.dateText).monospacedDigit()
            }
            .width(min: 60, ideal: 70)
            TableColumn("import.col.category") { row in
                Text(row.labelText)
            }
            TableColumn("import.col.merchant") { row in
                Text(row.merchant ?? "")
            }
            TableColumn("import.col.amount") { row in
                VStack(alignment: .trailing, spacing: 0) {
                    Text(row.amountText).monospacedDigit()
                    if let gross = row.grossText {
                        Text(gross).font(.caption).foregroundStyle(.secondary).monospacedDigit()
                    }
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .width(min: 80, ideal: 100)
            TableColumn("import.col.note") { row in
                Text(row.note ?? "").foregroundStyle(.secondary).lineLimit(1)
            }
            TableColumn("import.col.status") { row in
                ImportRowStatusView(row: row)
            }
            .width(min: 140, ideal: 190)
            TableColumn("") { row in
                Button("import.row.edit", systemImage: "pencil") { onEdit(row) }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .accessibilityLabel(Text("import.row.editNamed \(row.sheetText)"))
            }
            .width(30)
        }
        .frame(height: min(CGFloat(max(rows.count, 1)) * 44 + 36, 520))
    }
}
