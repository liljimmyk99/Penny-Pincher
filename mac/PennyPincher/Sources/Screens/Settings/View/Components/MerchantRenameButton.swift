import SwiftUI

/// The pencil at the end of a merchant's row.
struct MerchantRenameButton: View {
    let merchant: MerchantSummary
    let onRename: (String) -> Void

    var body: some View {
        Button(String(localized: "merchants.rename.accessibility \(merchant.name)"), systemImage: "pencil", action: rename)
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
            .help(Text("merchants.menu.rename"))
    }

    /// Click: passes the merchant's id to `onRename`, which opens the rename field.
    private func rename() { onRename(merchant.id) }
}
