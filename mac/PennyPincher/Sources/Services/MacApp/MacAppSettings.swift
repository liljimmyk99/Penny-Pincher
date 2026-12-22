import Foundation
import Observation

/// Settings › Mac app (root AGENTS.md §6.15): kept on this Mac, never on the
/// server. Launch at login is whatever macOS reports; the menu bar quick add
/// switch and its shortcut are in `UserDefaults`.
@MainActor
@Observable
final class MacAppSettings {
    static let quickAddKey = "macApp.quickAddEnabled"
    static let shortcutKey = "macApp.quickAddShortcut"

    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let loginItem: LoginItemService
    /// Called whenever the shortcut that should be live changes (nil: none).
    @ObservationIgnored var onHotKeyChange: @MainActor (KeyShortcut?) -> Void = { _ in }

    private(set) var launchAtLogin: LoginItemStatus

    /// The menu bar item is shown; off by default.
    var quickAddEnabled: Bool {
        didSet {
            guard quickAddEnabled != oldValue else { return }
            defaults.set(quickAddEnabled, forKey: Self.quickAddKey)
            hotKeyChanged()
        }
    }

    /// Opens quick add from any app; off (nil) by default.
    var shortcut: KeyShortcut? {
        didSet {
            guard shortcut != oldValue else { return }
            if let shortcut, let data = try? JSONEncoder().encode(shortcut) {
                defaults.set(data, forKey: Self.shortcutKey)
            } else {
                defaults.removeObject(forKey: Self.shortcutKey)
            }
            hotKeyChanged()
        }
    }

    /// While the recorder listens, the shortcut is let go, so pressing it records it again.
    var isHotKeyPaused = false {
        didSet { if isHotKeyPaused != oldValue { hotKeyChanged() } }
    }

    /// Reads the stored settings and what macOS reports for launch at login.
    /// - Parameters:
    ///   - defaults: Where the switch and the shortcut are kept.
    ///   - loginItem: Registers the app to open at login; tests pass a fake.
    init(defaults: UserDefaults = .standard, loginItem: LoginItemService = SystemLoginItem()) {
        self.defaults = defaults
        self.loginItem = loginItem
        launchAtLogin = loginItem.status
        quickAddEnabled = defaults.bool(forKey: Self.quickAddKey)
        shortcut = defaults.data(forKey: Self.shortcutKey).flatMap { try? JSONDecoder().decode(KeyShortcut.self, from: $0) }
    }

    /// The shortcut to register: only while quick add is on and the recorder isn't listening.
    var activeHotKey: KeyShortcut? {
        quickAddEnabled && !isHotKeyPaused ? shortcut : nil
    }

    /// Turns launch at login on or off; macOS's answer becomes the state.
    /// - Parameter on: Whether the app should open at login.
    /// - Throws: The system's error when it refuses; the state is refreshed either way.
    func setLaunchAtLogin(_ on: Bool) throws {
        defer { refreshLaunchAtLogin() }
        if on {
            try loginItem.register()
        } else {
            try loginItem.unregister()
        }
    }

    /// The person may have changed it in System Settings.
    func refreshLaunchAtLogin() {
        launchAtLogin = loginItem.status
    }

    /// Opens System Settings at Login Items, where the person can approve the app.
    func openLoginItems() {
        loginItem.openSystemSettings()
    }

    /// Passes on the shortcut that should be live now.
    private func hotKeyChanged() {
        onHotKeyChange(activeHotKey)
    }
}
