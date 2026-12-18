import SwiftUI

/// Edit and Delete for a saved trend, in the list's context menu and the detail's menu.
struct SavedTrendActions: View {
    let id: String
    let onEdit: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        Button("trends.edit", systemImage: "pencil") { onEdit(id) }
        Button("trends.delete", systemImage: "trash", role: .destructive) { onDelete(id) }
    }
}
