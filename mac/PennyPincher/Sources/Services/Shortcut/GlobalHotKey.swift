import Carbon.HIToolbox

/// The quick add shortcut, live in every app. Carbon's `RegisterEventHotKey`
/// is still the API for this: it needs no Accessibility permission and works
/// in the sandbox (an `NSEvent` global monitor needs both and can't swallow the key).
@MainActor
final class GlobalHotKey {
    private static let signature: OSType = 0x5050_5141 // "PPQA"

    private let onPress: @MainActor () -> Void
    private var hotKey: EventHotKeyRef?
    private var handler: EventHandlerRef?

    /// Creates the hot key; nothing is live until `register`.
    /// - Parameter onPress: Runs when the shortcut is pressed in any app.
    init(onPress: @escaping @MainActor () -> Void) {
        self.onPress = onPress
    }

    /// Replaces the registered shortcut. After a refusal none is registered.
    /// - Parameter shortcut: The shortcut to make live, or nil for none.
    /// - Returns: False when macOS refuses it, usually because another app already uses it.
    @discardableResult
    func register(_ shortcut: KeyShortcut?) -> Bool {
        unregister()
        guard let shortcut else { return true }
        installHandler()
        var ref: EventHotKeyRef?
        let status = RegisterEventHotKey(UInt32(shortcut.keyCode), Self.carbonModifiers(shortcut.modifiers),
                                         EventHotKeyID(signature: Self.signature, id: 1),
                                         GetApplicationEventTarget(), 0, &ref)
        guard status == noErr, let ref else { return false }
        hotKey = ref
        return true
    }

    /// Lets the shortcut go. Does nothing when none is registered.
    func unregister() {
        if let hotKey { UnregisterEventHotKey(hotKey) }
        hotKey = nil
    }

    /// Translates modifiers into Carbon's flags.
    /// - Parameter modifiers: The shortcut's modifiers.
    /// - Returns: The flags combined.
    static func carbonModifiers(_ modifiers: KeyShortcut.Modifiers) -> UInt32 {
        var flags = 0
        if modifiers.contains(.command) { flags |= cmdKey }
        if modifiers.contains(.option) { flags |= optionKey }
        if modifiers.contains(.control) { flags |= controlKey }
        if modifiers.contains(.shift) { flags |= shiftKey }
        return UInt32(flags)
    }

    /// Called by the Carbon handler when the shortcut is pressed.
    fileprivate func pressed() {
        onPress()
    }

    /// One handler for the app's lifetime; Carbon calls it on the main thread.
    private func installHandler() {
        guard handler == nil else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), hotKeyPressed, 1, &spec,
                            Unmanaged.passUnretained(self).toOpaque(), &handler)
    }
}

/// The C callback Carbon runs, on the main thread, when the hot key is pressed.
/// - Parameters:
///   - event: Unused.
///   - context: The `GlobalHotKey` given to `InstallEventHandler`, unretained.
/// - Returns: `noErr`, or `eventNotHandledErr` without a context.
private func hotKeyPressed(_: EventHandlerCallRef?, _ event: EventRef?, _ context: UnsafeMutableRawPointer?) -> OSStatus {
    guard let context else { return OSStatus(eventNotHandledErr) }
    let hotKey = Unmanaged<GlobalHotKey>.fromOpaque(context).takeUnretainedValue()
    MainActor.assumeIsolated { hotKey.pressed() }
    return noErr
}
