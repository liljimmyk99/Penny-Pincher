import SwiftUI

/// "N selected" with Edit selected, Delete, and the offer to select every matching entry.
struct SearchSelectionBar: View {
    let selectionText: String
    let total: Int
    let offersAllMatching: Bool
    let isTooMany: Bool
    let isWorking: Bool
    let onSelectAllMatching: () -> Void
    let onEdit: () -> Void
    let onDelete: () -> Void
    let onClear: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(selectionText).font(.headline)
                Spacer()
                Button("search.selection.edit", systemImage: "pencil", action: onEdit).disabled(isWorking)
                Button("search.selection.delete", systemImage: "trash", role: .destructive, action: onDelete)
                    .disabled(isWorking)
                Button("search.selection.clear", action: onClear)
            }
            if offersAllMatching {
                Button("search.selection.allMatching \(total)", action: onSelectAllMatching).buttonStyle(.link)
            }
            if isTooMany {
                Text("search.selection.tooMany \(total)").font(.caption).foregroundStyle(Color.unconfirmed)
            }
        }
        .padding(10)
        .background(.quaternary, in: .rect(cornerRadius: 8))
        .accessibilityElement(children: .contain)
    }
}
