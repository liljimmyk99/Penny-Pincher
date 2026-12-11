import SwiftUI

/// The merchant table's context menu: Rename one row.
struct MerchantsTableMenu: View {
    let ids: Set<String>
    let onRename: (String) -> Void

    var body: some View {
        if ids.count == 1, let id = ids.first {
            Button("merchants.menu.rename") { onRename(id) }
        }
    }
}
