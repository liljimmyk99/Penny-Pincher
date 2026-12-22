import AppKit

/// Hands the app's key presses to the shortcut recorder while it listens.
@MainActor
protocol KeyCapturing: AnyObject {
    /// `handler` returns true when it used the key, which then goes no further.
    /// - Parameter handler: Receives each key press until `stop()`.
    func start(_ handler: @escaping @MainActor (KeyPress) -> Bool)
    /// Stops listening. Does nothing when it isn't.
    func stop()
}

/// A local `NSEvent` monitor: only key presses sent to this app, so it needs
/// no Accessibility permission.
@MainActor
final class KeyEventMonitor: KeyCapturing {
    private var monitor: Any?

    /// Starts the monitor, replacing any earlier one.
    /// - Parameter handler: Receives each key press; true keeps it from the rest of the app.
    func start(_ handler: @escaping @MainActor (KeyPress) -> Bool) {
        stop()
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            let press = Self.press(event)
            let used = MainActor.assumeIsolated { handler(press) }
            return used ? nil : event
        }
    }

    /// Removes the monitor, if there is one.
    func stop() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }

    /// Reads the recorder's key press from an event.
    /// - Parameter event: A key-down event.
    /// - Returns: The key, the ⌃⌥⇧⌘ modifiers, and what it types without them (⇧ still counts).
    nonisolated static func press(_ event: NSEvent) -> KeyPress {
        let flags = event.modifierFlags
        var modifiers: KeyShortcut.Modifiers = []
        if flags.contains(.control) { modifiers.insert(.control) }
        if flags.contains(.option) { modifiers.insert(.option) }
        if flags.contains(.shift) { modifiers.insert(.shift) }
        if flags.contains(.command) { modifiers.insert(.command) }
        return KeyPress(keyCode: event.keyCode, modifiers: modifiers,
                        characters: event.charactersIgnoringModifiers ?? "")
    }
}
