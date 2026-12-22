import SwiftUI

/// The merchant table's context menu: Edit or Delete one row. Delete is off,
/// with the reason, for a merchant in use.
struct MerchantsTableMenu: View {
    let ids: Set<String>
    let merchants: [MerchantSummary]
    let onEdit: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        if ids.count == 1, let id = ids.first {
            Button("merchants.menu.edit") { onEdit(id) }
            if let merchant = merchants.first(where: { $0.id == id }) {
                Button("merchants.menu.delete", role: .destructive) { onDelete(id) }
                    .disabled(!MerchantsSettingsViewModel.canDelete(merchant))
                    .help(MerchantsSettingsViewModel.deleteHelp(merchant) ?? "")
            }
        }
    }
}
