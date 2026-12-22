import AppKit
import SwiftUI

/// The menu bar: every shortcut of issue 419 is a menu item here, so it can be found. The list
/// in Settings › Keyboard Shortcuts (`MacShortcut`) must match.
struct AppCommands: Commands {
    let main: MainViewModel?
    /// Opened from here, not through the main window, so ⌘/ works signed out too.
    @Environment(\.openSettings) private var openSettings

    var body: some Commands {
        SidebarCommands()
        CommandGroup(replacing: .newItem) {
            Button("menu.newExpense") { main?.newExpense() }
                .keyboardShortcut("n")
                .disabled(!(main?.canAddEntries ?? false))
            Button("menu.newIncome") { main?.newIncome() }
                .keyboardShortcut("n", modifiers: [.command, .shift])
                .disabled(!(main?.canAddEntries ?? false))
            Button("menu.newRefund") { main?.newRefund() }
                .keyboardShortcut("r", modifiers: [.command, .option])
                .disabled(!(main?.canAddEntries ?? false))
            Divider()
            Button("menu.import") { main?.go(to: .importData) }
                .keyboardShortcut("i", modifiers: [.command, .shift])
                .disabled(!(main?.canAddEntries ?? false))
            Button("menu.export") { main?.openExport() }
                .keyboardShortcut("e", modifiers: [.command, .shift])
                .disabled(!(main?.canAddEntries ?? false))
        }
        CommandGroup(replacing: .help) {
            Button("menu.shortcuts") { showShortcuts() }
                .keyboardShortcut("/")
        }
        CommandGroup(after: .pasteboard) {
            Divider()
            Button("menu.confirmEntry") { Task { await main?.confirmSelectedEntry() } }
                .keyboardShortcut(.return)
                .disabled(!(main?.hasSelectedEntry ?? false))
            Button("menu.deleteEntry") { deleteEntry() }
                .keyboardShortcut(.delete)
                .disabled(!(main?.hasSelectedEntry ?? false))
            Button("menu.applyTemplate") { Task { await main?.chooseTemplate() } }
                .keyboardShortcut("t", modifiers: [.command, .shift])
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
            Button("menu.currentMonth") { main?.showCurrentMonth() }
                .keyboardShortcut("t")
                .disabled(!(main?.canJumpToCurrentMonth ?? false))
            Button("menu.previousYear") { main?.previousYear() }
                .keyboardShortcut("[", modifiers: [.command, .option])
                .disabled(!(main?.canChangeYear ?? false))
            Button("menu.nextYear") { main?.nextYear() }
                .keyboardShortcut("]", modifiers: [.command, .option])
                .disabled(!(main?.canChangeYear ?? false))
            Button("menu.toggleYearly") { main?.toggleYearly() }
                .keyboardShortcut("y")
                .disabled(!(main?.canAddEntries ?? false))
            Button("menu.toggleChart") { main?.toggleChart() }
                .keyboardShortcut("d")
                .disabled(!(main?.canToggleChart ?? false))
            Divider()
            Button("sidebar.summary") { main?.go(to: .summary) }
                .keyboardShortcut("1")
                .disabled(!(main?.canAddEntries ?? false))
            Button("sidebar.transactions") { main?.go(to: .transactions) }
                .keyboardShortcut("2")
                .disabled(!(main?.canAddEntries ?? false))
            Button("sidebar.trends") { main?.go(to: .trends) }
                .keyboardShortcut("3")
                .disabled(!(main?.canAddEntries ?? false))
        }
    }

    private var reviewUndoActive: Bool { (main?.isReviewingImport ?? false) && !Self.isEditingText }

    /// Search's edit history takes Undo and Redo while no text is being edited.
    private var searchUndoActive: Bool { (main?.isSearching ?? false) && !Self.isEditingText }

    private static var isEditingText: Bool { NSApp.keyWindow?.firstResponder is NSText }

    /// Help ▸ Keyboard Shortcuts: the Settings window at its list.
    private func showShortcuts() {
        main?.navigator.section = .shortcuts
        openSettings()
    }

    /// Edit ▸ Delete Entry. While text is being edited ⌘⌫ keeps its usual meaning there.
    private func deleteEntry() {
        if Self.isEditingText {
            NSApp.sendAction(#selector(NSResponder.deleteToBeginningOfLine(_:)), to: nil, from: nil)
        } else {
            main?.deleteSelectedEntry()
        }
    }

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
