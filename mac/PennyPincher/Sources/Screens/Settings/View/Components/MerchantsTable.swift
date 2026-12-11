import SwiftUI

/// The merchants with their entry counts. ⌘-click or ⇧-click selects several
/// to merge; double-click renames.
struct MerchantsTable: View {
    let merchants: [MerchantSummary]
    @Binding var selection: Set<String>
    let onRename: (String) -> Void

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
                MerchantRenameButton(merchant: merchant, onRename: onRename)
            }
            .width(44)
        }
        .contextMenu(forSelectionType: String.self) { ids in
            MerchantsTableMenu(ids: ids, onRename: onRename)
        } primaryAction: { ids in
            if ids.count == 1, let id = ids.first { onRename(id) }
        }
    }
}
