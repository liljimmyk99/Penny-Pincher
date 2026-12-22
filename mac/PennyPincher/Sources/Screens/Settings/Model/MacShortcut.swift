import Foundation

/// One line of Settings › Keyboard Shortcuts. It lists what `AppCommands` and the screens bind,
/// and mac/README.md is checked against it.
struct MacShortcut: Identifiable {
    let keys: String
    let label: LocalizedStringResource

    var id: String { keys }

    /// A titled run of shortcuts.
    struct Group: Identifiable {
        let id: String
        let title: LocalizedStringResource
        let shortcuts: [MacShortcut]
    }

    static let groups: [Group] = [
        Group(id: "create", title: "shortcuts.group.create", shortcuts: [
            MacShortcut(keys: "⌘N", label: "menu.newExpense"),
            MacShortcut(keys: "⇧⌘N", label: "menu.newIncome"),
            MacShortcut(keys: "⌥⌘R", label: "menu.newRefund"),
            MacShortcut(keys: "⌘↩", label: "shortcuts.save"),
            MacShortcut(keys: "Esc", label: "shortcuts.cancel")
        ]),
        Group(id: "go", title: "shortcuts.group.go", shortcuts: [
            MacShortcut(keys: "⌘1", label: "sidebar.summary"),
            MacShortcut(keys: "⌘2", label: "sidebar.transactions"),
            MacShortcut(keys: "⌘3", label: "sidebar.trends"),
            MacShortcut(keys: "⌘,", label: "shortcuts.settings"),
            MacShortcut(keys: "⇧⌘I", label: "menu.import"),
            MacShortcut(keys: "⇧⌘E", label: "menu.export")
        ]),
        Group(id: "month", title: "shortcuts.group.month", shortcuts: [
            MacShortcut(keys: "⌘[", label: "menu.previousMonth"),
            MacShortcut(keys: "⌘]", label: "menu.nextMonth"),
            MacShortcut(keys: "⌘T", label: "menu.currentMonth"),
            MacShortcut(keys: "⌥⌘[", label: "menu.previousYear"),
            MacShortcut(keys: "⌥⌘]", label: "menu.nextYear"),
            MacShortcut(keys: "⌘Y", label: "menu.toggleYearly"),
            MacShortcut(keys: "⌘D", label: "menu.toggleChart")
        ]),
        Group(id: "lists", title: "shortcuts.group.lists", shortcuts: [
            MacShortcut(keys: "⌘F", label: "menu.find"),
            MacShortcut(keys: "↑ ↓", label: "shortcuts.move"),
            MacShortcut(keys: "↩", label: "shortcuts.edit"),
            MacShortcut(keys: "Space", label: "shortcuts.select"),
            MacShortcut(keys: "⌘A", label: "shortcuts.selectAll"),
            MacShortcut(keys: "⌘⌫", label: "shortcuts.delete")
        ]),
        Group(id: "templates", title: "shortcuts.group.templates", shortcuts: [
            MacShortcut(keys: "⇧⌘T", label: "menu.applyTemplate"),
            MacShortcut(keys: "⌘↩ (row)", label: "menu.confirmEntry")
        ]),
        Group(id: "app", title: "shortcuts.group.app", shortcuts: [
            MacShortcut(keys: "⌘/", label: "menu.shortcuts"),
            MacShortcut(keys: "⌃⌘S", label: "shortcuts.sidebar"),
            MacShortcut(keys: "⌘Z", label: "menu.undo"),
            MacShortcut(keys: "⇧⌘Z", label: "menu.redo")
        ])
    ]

    /// The groups with only the lines whose keys or name contain the text.
    /// - Parameter query: The search text; blank keeps everything.
    /// - Returns: The groups that still have a line.
    static func matching(_ query: String) -> [Group] {
        let text = query.trimmed
        guard !text.isEmpty else { return groups }
        return groups.compactMap { group in
            let found = group.shortcuts.filter {
                $0.keys.localizedCaseInsensitiveContains(text)
                    || String(localized: $0.label).localizedCaseInsensitiveContains(text)
            }
            return found.isEmpty ? nil : Group(id: group.id, title: group.title, shortcuts: found)
        }
    }
}
