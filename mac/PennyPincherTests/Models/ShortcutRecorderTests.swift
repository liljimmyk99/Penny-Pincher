import Testing
@testable import PennyPincher

@Suite("Shortcut recorder")
struct ShortcutRecorderTests {
    @Test("Accepts a key with ⌘, ⌃ or ⌥", arguments: [
        (KeyPress(keyCode: 49, modifiers: [.control, .option], characters: " "), "⌃⌥Space"),
        (KeyPress(keyCode: 14, modifiers: [.command, .shift], characters: "e"), "⇧⌘E"),
        (KeyPress(keyCode: 0, modifiers: [.option], characters: "a"), "⌥A"),
        (KeyPress(keyCode: 96, modifiers: [.control], characters: ""), "⌃F5"),
        (KeyPress(keyCode: 126, modifiers: [.command, .option, .control, .shift], characters: ""), "⌃⌥⇧⌘↑"),
    ])
    func accepts(press: KeyPress, display: String) throws {
        guard case .recorded(let shortcut) = ShortcutRecorder.handle(press) else {
            Issue.record("expected a shortcut")
            return
        }
        #expect(shortcut.keyCode == press.keyCode)
        #expect(shortcut.modifiers == press.modifiers)
        #expect(shortcut.displayText == display)
    }

    @Test("Rejects a key without ⌘, ⌃ or ⌥ (⇧ alone is not enough)", arguments: [
        KeyPress(keyCode: 14, characters: "e"),
        KeyPress(keyCode: 14, modifiers: [.shift], characters: "E"),
        KeyPress(keyCode: 49, characters: " "),
        KeyPress(keyCode: 96, modifiers: [.shift]),
    ])
    func rejects(press: KeyPress) {
        #expect(ShortcutRecorder.handle(press) == .needsModifier)
    }

    @Test("Esc cancels and Delete clears, whatever is held", arguments: [
        (KeyPress(keyCode: 53), ShortcutRecorder.Outcome.cancelled),
        (KeyPress(keyCode: 53, modifiers: [.command]), .cancelled),
        (KeyPress(keyCode: 51), .cleared),
        (KeyPress(keyCode: 117), .cleared),
        (KeyPress(keyCode: 51, modifiers: [.command]), .cleared),
    ])
    func specialKeys(press: KeyPress, outcome: ShortcutRecorder.Outcome) {
        #expect(ShortcutRecorder.handle(press) == outcome)
    }

    @Test("A key that types nothing and has no name is not kept")
    func unnamed() {
        #expect(ShortcutRecorder.handle(KeyPress(keyCode: 200, modifiers: [.command])) == .needsModifier)
    }
}
