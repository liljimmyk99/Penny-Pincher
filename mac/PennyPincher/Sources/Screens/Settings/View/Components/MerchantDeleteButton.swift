import SwiftUI

/// The trash at the end of a merchant's row: off, with the reason as its help,
/// when entries or template items use the merchant (merge or rename it instead).
struct MerchantDeleteButton: View {
    let merchant: MerchantSummary
    let onDelete: (String) -> Void

    var body: some View {
        Button(String(localized: "merchants.delete.accessibility \(merchant.name)"), systemImage: "trash", action: delete)
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
            .disabled(!MerchantsSettingsViewModel.canDelete(merchant))
            .help(Text(MerchantsSettingsViewModel.deleteHelp(merchant) ?? String(localized: "merchants.menu.delete")))
    }

    /// Click: passes the merchant's id to `onDelete`, which asks for confirmation.
    private func delete() { onDelete(merchant.id) }
}
