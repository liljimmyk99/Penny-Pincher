import Foundation

/// The menu bar quick add's global keyboard shortcut (root AGENTS.md §6.15):
/// a virtual key code, its modifiers and the key's label as typed. Stored as
/// JSON in `UserDefaults` on this Mac only.
struct KeyShortcut: Codable, Equatable, Hashable, Sendable {
    struct Modifiers: OptionSet, Codable, Hashable, Sendable {
        let rawValue: Int

        static let control = Modifiers(rawValue: 1 << 0)
        static let option = Modifiers(rawValue: 1 << 1)
        static let shift = Modifiers(rawValue: 1 << 2)
        static let command = Modifiers(rawValue: 1 << 3)

        /// A shortcut needs at least one of these; ⇧ alone is not enough.
        static let required: Modifiers = [.control, .option, .command]

        /// In the order macOS menus show them: ⌃⌥⇧⌘.
        var symbols: String {
            var text = ""
            if contains(.control) { text += "⌃" }
            if contains(.option) { text += "⌥" }
            if contains(.shift) { text += "⇧" }
            if contains(.command) { text += "⌘" }
            return text
        }
    }

    /// The hardware key (`kVK_*`), so the shortcut works whatever the layout types.
    var keyCode: UInt16
    var modifiers: Modifiers
    /// What the key is called: "E", "Space", "F5".
    var key: String

    /// "⌃⌥Space", "⇧⌘E".
    var displayText: String { modifiers.symbols + key }
}
