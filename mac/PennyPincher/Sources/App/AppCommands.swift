import AppKit
import SwiftUI

/// The menu bar: File ▸ New Expense (⌘N), View ▸ Toggle Sidebar (⌃⌘S) and
/// View ▸ Previous/Next Month (⌘[ and ⌘], which text fields leave alone).
struct AppCommands: Commands {
    let main: MainViewModel?

    var body: some Commands {
        SidebarCommands()
        CommandGroup(replacing: .newItem) {
            Button("menu.newExpense") { main?.newExpense() }
                .keyboardShortcut("n")
                .disabled(!(main?.canAddEntries ?? false))
        }
        // The standard Undo and Redo, except while an import is in review and no text is being edited.
        CommandGroup(replacing: .undoRedo) {
            Button("menu.undo") { undo() }
                .keyboardShortcut("z")
                .disabled(reviewUndoActive ? !(main?.importReviewUndo ?? false) : false)
            Button("menu.redo") { redo() }
                .keyboardShortcut("z", modifiers: [.command, .shift])
                .disabled(reviewUndoActive ? !(main?.importReviewRedo ?? false) : false)
        }
        CommandGroup(after: .sidebar) {
            Divider()
            Button("menu.previousMonth") { main?.previousMonth() }
                .keyboardShortcut("[")
                .disabled(!(main?.canChangeMonth ?? false))
            Button("menu.nextMonth") { main?.nextMonth() }
                .keyboardShortcut("]")
                .disabled(!(main?.canChangeMonth ?? false))
        }
    }

    private var reviewUndoActive: Bool { (main?.isReviewingImport ?? false) && !Self.isEditingText }

    private static var isEditingText: Bool { NSApp.keyWindow?.firstResponder is NSText }

    private func undo() {
        if reviewUndoActive { main?.undoImportReview() } else { NSApp.sendAction(Selector(("undo:")), to: nil, from: nil) }
    }

    private func redo() {
        if reviewUndoActive { main?.redoImportReview() } else { NSApp.sendAction(Selector(("redo:")), to: nil, from: nil) }
    }
}
