import SwiftUI

/// The latest edits, newest first, with Undo for the newest one not undone and Redo for the one undone last.
struct EditHistoryPopover: View {
    let history: BulkEditHistory
    let canUndo: Bool
    let canRedo: Bool
    let onUndo: () -> Void
    let onRedo: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("search.history.title").font(.headline)
                Spacer()
                Button("search.history.undo", systemImage: "arrow.uturn.backward", action: onUndo).disabled(!canUndo)
                Button("search.history.redo", systemImage: "arrow.uturn.forward", action: onRedo).disabled(!canRedo)
            }
            if history.items.isEmpty {
                Text("search.history.empty").foregroundStyle(.secondary)
            } else {
                List(history.items) { batch in
                    VStack(alignment: .leading, spacing: 1) {
                        if batch.isDelete {
                            Text("search.history.deleted \(batch.entriesChanged)")
                        } else {
                            Text("search.history.item \(batch.entriesChanged) \(batch.fields.joined(separator: ", "))")
                        }
                        HStack {
                            Text(Formats.current.dateTime(batch.createdAt)).foregroundStyle(.secondary)
                            if batch.undone { Text("search.history.undone").foregroundStyle(Color.unconfirmed) }
                        }
                        .font(.caption)
                    }
                    .accessibilityElement(children: .combine)
                }
                .frame(height: 220)
            }
        }
        .padding()
        .frame(width: 380)
    }
}
