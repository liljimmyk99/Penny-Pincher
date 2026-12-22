import Foundation

/// One key pressed while the shortcut recorder listens: the hardware key, the
/// modifiers held and the characters it types without them.
struct KeyPress: Equatable, Sendable {
    var keyCode: UInt16
    var modifiers: KeyShortcut.Modifiers
    var characters: String

    /// Creates a key press.
    /// - Parameters:
    ///   - keyCode: The hardware key (`kVK_*`).
    ///   - modifiers: The modifiers held down; none by default.
    ///   - characters: What the key types without the modifiers; empty by default.
    init(keyCode: UInt16, modifiers: KeyShortcut.Modifiers = [], characters: String = "") {
        self.keyCode = keyCode
        self.modifiers = modifiers
        self.characters = characters
    }
}
