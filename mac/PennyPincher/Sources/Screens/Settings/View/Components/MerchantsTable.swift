import SwiftUI

/// The merchants with their entry counts. ⌘-click or ⇧-click selects several
/// to merge; double-click renames.
struct MerchantsTable: View {
    let merchants: [MerchantSummary]
    @Binding var selection: Set<String>
    let onRename: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        Table(merchants, selection: $selection) {
            TableColumn("merchants.column.name") { merchant in
                Text(merchant.name)
            }
            TableColumn("merchants.column.entries") { merchant in
                Text("merchants.entries \(merchant.entryCount)")
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .width(min: 90, ideal: 110, max: 140)
            TableColumn("merchants.column.actions") { merchant in
                HStack(spacing: 4) {
                    MerchantRenameButton(merchant: merchant, onRename: onRename)
                    MerchantDeleteButton(merchant: merchant, onDelete: onDelete)
                }
            }
            .width(64)
        }
        .contextMenu(forSelectionType: String.self) { ids in
            MerchantsTableMenu(ids: ids, merchants: merchants, onRename: onRename, onDelete: onDelete)
        } primaryAction: { ids in
            if ids.count == 1, let id = ids.first { onRename(id) }
        }
    }
}
