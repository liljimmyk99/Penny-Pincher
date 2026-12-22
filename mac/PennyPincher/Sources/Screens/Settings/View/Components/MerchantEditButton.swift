import SwiftUI

/// The pencil at the end of a merchant's row.
struct MerchantEditButton: View {
    let merchant: MerchantSummary
    let onEdit: (String) -> Void

    var body: some View {
        Button(String(localized: "merchants.edit.accessibility \(merchant.name)"), systemImage: "pencil", action: edit)
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
            .help(Text("merchants.menu.edit"))
    }

    /// Click: passes the merchant's id to `onEdit`, which opens the edit sheet.
    private func edit() { onEdit(merchant.id) }
}
