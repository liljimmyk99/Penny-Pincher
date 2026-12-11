import Foundation
import Observation

/// Settings › Mac app (root AGENTS.md §6.15, #262): launch at login, the menu
/// bar quick add and its shortcut recorder. Works signed out: nothing here is
/// stored on the server.
@MainActor
@Observable
final class MacAppSettingsViewModel {
    @ObservationIgnored private let settings: MacAppSettings
    @ObservationIgnored private let keys: KeyCapturing
    private(set) var isRecording = false
    /// Why the last key wasn't kept, while recording.
    private(set) var recorderHint: String?
    private(set) var errorMessage: String?

    init(settings: MacAppSettings, keys: KeyCapturing = KeyEventMonitor()) {
        self.settings = settings
        self.keys = keys
    }

    // MARK: Launch at login

    var launchAtLogin: Bool {
        get { settings.launchAtLogin == .enabled || settings.launchAtLogin == .requiresApproval }
        set { setLaunchAtLogin(newValue) }
    }

    var canChangeLaunchAtLogin: Bool { settings.launchAtLogin != .unavailable }

    /// Registered, but blocked in System Settings › Login Items.
    var needsApproval: Bool { settings.launchAtLogin == .requiresApproval }

    func setLaunchAtLogin(_ on: Bool) {
        errorMessage = nil
        do {
            try settings.setLaunchAtLogin(on)
        } catch {
            errorMessage = String(localized: "settings.macApp.launchAtLogin.error")
        }
    }

    func openLoginItems() {
        settings.openLoginItems()
    }

    /// The window came forward: the person may have changed it in System Settings.
    func refresh() {
        settings.refreshLaunchAtLogin()
    }

    // MARK: Quick add

    var quickAddEnabled: Bool {
        get { settings.quickAddEnabled }
        set {
            settings.quickAddEnabled = newValue
            if !newValue { stopRecording() }
        }
    }

    var shortcutText: String? { settings.shortcut?.displayText }
    var hasShortcut: Bool { settings.shortcut != nil }

    /// What the recorder field says.
    var recorderTitle: String {
        if isRecording { return String(localized: "settings.macApp.shortcut.recording") }
        return shortcutText ?? String(localized: "settings.macApp.shortcut.record")
    }

    var recorderAccessibilityValue: String {
        shortcutText ?? String(localized: "settings.macApp.shortcut.none")
    }

    func toggleRecording() {
        if isRecording { stopRecording() } else { startRecording() }
    }

    func startRecording() {
        guard quickAddEnabled, !isRecording else { return }
        recorderHint = nil
        isRecording = true
        settings.isHotKeyPaused = true
        keys.start { [weak self] press in self?.handle(press) ?? false }
    }

    func stopRecording() {
        guard isRecording else { return }
        keys.stop()
        isRecording = false
        recorderHint = nil
        settings.isHotKeyPaused = false
    }

    /// One key while recording. Returns true when the key was used.
    @discardableResult
    func handle(_ press: KeyPress) -> Bool {
        guard isRecording else { return false }
        switch ShortcutRecorder.handle(press) {
        case .recorded(let shortcut):
            settings.shortcut = shortcut
            stopRecording()
        case .cancelled:
            stopRecording()
        case .cleared:
            settings.shortcut = nil
            stopRecording()
        case .needsModifier:
            recorderHint = String(localized: "settings.macApp.shortcut.needsModifier")
        }
        return true
    }

    func clearShortcut() {
        stopRecording()
        settings.shortcut = nil
    }
}
