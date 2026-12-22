import SwiftUI

/// The merchants with their entry counts. ⌘-click or ⇧-click selects several
/// to merge; double-click edits; a column heading sorts.
struct MerchantsTable: View {
    let merchants: [MerchantSummary]
    @Binding var selection: Set<String>
    @Binding var sortOrder: [KeyPathComparator<MerchantSummary>]
    let onEdit: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        Table(merchants, selection: $selection, sortOrder: $sortOrder) {
            TableColumn("merchants.column.name", value: \.name, comparator: .localizedStandard) { merchant in
                Text(merchant.name)
            }
            TableColumn("merchants.column.entries", value: \.entryCount) { merchant in
                Text("merchants.entries \(merchant.entryCount)")
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .width(min: 90, ideal: 110, max: 140)
            TableColumn("merchants.column.actions") { merchant in
                HStack(spacing: 4) {
                    MerchantEditButton(merchant: merchant, onEdit: onEdit)
                    MerchantDeleteButton(merchant: merchant, onDelete: onDelete)
                }
            }
            .width(64)
        }
        .contextMenu(forSelectionType: String.self) { ids in
            MerchantsTableMenu(ids: ids, merchants: merchants, onEdit: onEdit, onDelete: onDelete)
        } primaryAction: { ids in
            if ids.count == 1, let id = ids.first { onEdit(id) }
        }
    }
}
