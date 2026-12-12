import SwiftUI

/// Undo and Redo for the review's edits, and the list of steps.
struct ImportHistoryControls: View {
    let history: ImportEditHistory
    let canUndo: Bool
    let canRedo: Bool
    let onUndo: () -> Void
    let onRedo: () -> Void
    @State private var isShowingSteps = false

    var body: some View {
        HStack {
            Button("import.history.undo", systemImage: "arrow.uturn.backward", action: onUndo).disabled(!canUndo)
            Button("import.history.redo", systemImage: "arrow.uturn.forward", action: onRedo).disabled(!canRedo)
            Button("import.history.steps", systemImage: "clock.arrow.circlepath") { isShowingSteps = true }
                .popover(isPresented: $isShowingSteps) {
                    ImportHistorySteps(history: history).frame(width: 320).padding()
                }
        }
    }
}
