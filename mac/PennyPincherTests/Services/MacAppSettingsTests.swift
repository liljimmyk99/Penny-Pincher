import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Mac app settings")
struct MacAppSettingsTests {
    let defaults = makeTestDefaults()
    let shortcut = KeyShortcut(keyCode: 49, modifiers: [.control, .option], key: "Space")

    @Test("Quick add and the shortcut are off by default")
    func defaultsOff() {
        let settings = MacAppSettings(defaults: defaults, loginItem: FakeLoginItem())
        #expect(!settings.quickAddEnabled)
        #expect(settings.shortcut == nil)
        #expect(settings.activeHotKey == nil)
        #expect(settings.launchAtLogin == .disabled)
    }

    @Test("Quick add and the shortcut are kept in UserDefaults")
    func persists() {
        let settings = MacAppSettings(defaults: defaults, loginItem: FakeLoginItem())
        settings.quickAddEnabled = true
        settings.shortcut = shortcut

        let reopened = MacAppSettings(defaults: defaults, loginItem: FakeLoginItem())
        #expect(reopened.quickAddEnabled)
        #expect(reopened.shortcut == shortcut)

        reopened.shortcut = nil
        #expect(defaults.data(forKey: MacAppSettings.shortcutKey) == nil)
        #expect(MacAppSettings(defaults: defaults, loginItem: FakeLoginItem()).shortcut == nil)
    }

    @Test("The shortcut is live only while quick add is on and the recorder isn't listening")
    func activeHotKey() {
        let settings = MacAppSettings(defaults: defaults, loginItem: FakeLoginItem())
        var registered: [KeyShortcut?] = []
        settings.onHotKeyChange = { registered.append($0) }

        settings.shortcut = shortcut
        #expect(settings.activeHotKey == nil)
        settings.quickAddEnabled = true
        #expect(settings.activeHotKey == shortcut)
        settings.isHotKeyPaused = true
        #expect(settings.activeHotKey == nil)
        settings.isHotKeyPaused = false
        settings.quickAddEnabled = false
        #expect(registered == [nil, shortcut, nil, shortcut, nil])
    }

    @Test("Launch at login follows what macOS reports", arguments: [
        (LoginItemStatus.enabled, LoginItemStatus.enabled),
        (.requiresApproval, .requiresApproval),
    ])
    func launchAtLogin(after: LoginItemStatus, expected: LoginItemStatus) throws {
        let item = FakeLoginItem()
        item.statusAfterRegister = after
        let settings = MacAppSettings(defaults: defaults, loginItem: item)
        try settings.setLaunchAtLogin(true)
        #expect(settings.launchAtLogin == expected)
        try settings.setLaunchAtLogin(false)
        #expect(settings.launchAtLogin == .disabled)
        #expect(item.calls == ["register", "unregister"])
        #expect(defaults.dictionaryRepresentation().keys.allSatisfy { !$0.hasPrefix("macApp.launch") })
    }

    @Test("A change made in System Settings shows on refresh")
    func refresh() {
        let item = FakeLoginItem()
        let settings = MacAppSettings(defaults: defaults, loginItem: item)
        item.status = .enabled
        settings.refreshLaunchAtLogin()
        #expect(settings.launchAtLogin == .enabled)
    }
}
