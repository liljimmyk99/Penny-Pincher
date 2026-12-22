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
        CommandGroup(after: .textEditing) {
            Button("menu.find") { main?.findEntries() }
                .keyboardShortcut("f")
                .disabled(!(main?.canAddEntries ?? false))
        }
        // The standard Undo and Redo, except while an import is in review and no text is being edited.
        CommandGroup(replacing: .undoRedo) {
            Button("menu.undo") { undo() }
                .keyboardShortcut("z")
                .disabled(reviewUndoActive ? !(main?.importReviewUndo ?? false) : (searchUndoActive ? !(main?.canUndoBulkEdit ?? false) : false))
            Button("menu.redo") { redo() }
                .keyboardShortcut("z", modifiers: [.command, .shift])
                .disabled(reviewUndoActive ? !(main?.importReviewRedo ?? false) : (searchUndoActive ? !(main?.canRedoBulkEdit ?? false) : false))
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

    /// Search's edit history takes Undo and Redo while no text is being edited.
    private var searchUndoActive: Bool { (main?.isSearching ?? false) && !Self.isEditingText }

    private static var isEditingText: Bool { NSApp.keyWindow?.firstResponder is NSText }

    /// Edit ▸ Undo: steps back the import review or Search's edit history when one of them is
    /// active, else sends the standard `undo:`.
    private func undo() {
        if reviewUndoActive { main?.undoImportReview() } else if searchUndoActive { main?.undoBulkEdit() } else { NSApp.sendAction(Selector(("undo:")), to: nil, from: nil) }
    }

    /// Edit ▸ Redo: steps forward the import review or Search's edit history when one of them is
    /// active, else sends the standard `redo:`.
    private func redo() {
        if reviewUndoActive { main?.redoImportReview() } else if searchUndoActive { main?.redoBulkEdit() } else { NSApp.sendAction(Selector(("redo:")), to: nil, from: nil) }
    }
}
