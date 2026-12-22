import Foundation

/// The shortcut recorder's rules (root AGENTS.md §6.15, #262), apart from any
/// key event plumbing so they can be tested: Esc cancels, Delete clears, and a
/// shortcut needs at least one of ⌘ ⌃ ⌥.
enum ShortcutRecorder {
    enum Outcome: Equatable, Sendable {
        /// Keep this shortcut and stop listening.
        case recorded(KeyShortcut)
        /// Esc: stop listening and keep the old shortcut.
        case cancelled
        /// Delete or Forward Delete: no shortcut.
        case cleared
        /// No ⌘, ⌃ or ⌥: keep listening and say why.
        case needsModifier
    }

    static let escape: UInt16 = 53
    static let delete: UInt16 = 51
    static let forwardDelete: UInt16 = 117

    /// Decides what a key press does while the recorder listens. Esc and Delete act whatever
    /// modifiers are held. A key with no name counts as `needsModifier`, so the recorder keeps
    /// listening.
    /// - Parameter press: The key pressed.
    /// - Returns: What the recorder should do next.
    static func handle(_ press: KeyPress) -> Outcome {
        switch press.keyCode {
        case escape: return .cancelled
        case delete, forwardDelete: return .cleared
        default: break
        }
        guard !press.modifiers.isDisjoint(with: .required) else { return .needsModifier }
        guard let key = keyName(press) else { return .needsModifier }
        return .recorded(KeyShortcut(keyCode: press.keyCode, modifiers: press.modifiers, key: key))
    }

    /// Named keys by hardware code (`kVK_*`); anything else by what it types.
    /// - Parameter press: The key pressed.
    /// - Returns: The key's label, uppercased when it is typed text, or nil when the key types
    ///   nothing visible.
    static func keyName(_ press: KeyPress) -> String? {
        if let named = named[press.keyCode] { return named }
        let typed = press.characters.trimmingCharacters(in: .whitespacesAndNewlines.union(.controlCharacters))
        return typed.isEmpty ? nil : typed.uppercased()
    }

    private static let named: [UInt16: String] = [
        49: "Space", 36: "↩", 76: "⌤", 48: "⇥",
        123: "←", 124: "→", 125: "↓", 126: "↑",
        115: "↖", 119: "↘", 116: "⇞", 121: "⇟",
        122: "F1", 120: "F2", 99: "F3", 118: "F4", 96: "F5", 97: "F6",
        98: "F7", 100: "F8", 101: "F9", 109: "F10", 103: "F11", 111: "F12",
        105: "F13", 107: "F14", 113: "F15", 106: "F16", 64: "F17", 79: "F18", 80: "F19", 90: "F20",
    ]
}
