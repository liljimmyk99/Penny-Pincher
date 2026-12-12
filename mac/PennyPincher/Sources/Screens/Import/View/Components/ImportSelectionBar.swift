import SwiftUI

/// "N rows selected" with the actions for them, and the offer to select every matching row.
struct ImportSelectionBar: View {
    let selectionText: String
    let total: Int
    let offersAllMatching: Bool
    let isWorking: Bool
    let onSelectAllMatching: () -> Void
    let onEdit: () -> Void
    let onSkip: () -> Void
    let onRestore: () -> Void
    let onRevert: () -> Void
    let onClear: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(selectionText).font(.headline)
                Spacer()
                Button("import.selection.edit", systemImage: "pencil", action: onEdit)
                Button("import.selection.skip", systemImage: "forward.end", action: onSkip)
                Button("import.selection.restore", systemImage: "arrow.uturn.backward", action: onRestore)
                Button("import.selection.revert", systemImage: "arrow.counterclockwise", action: onRevert)
                Button("import.selection.clear", action: onClear)
            }
            .disabled(isWorking)
            if offersAllMatching {
                Button("import.selection.allMatching \(total)", action: onSelectAllMatching)
                    .buttonStyle(.link)
            }
        }
        .padding(10)
        .background(.quaternary, in: .rect(cornerRadius: 8))
    }
}
