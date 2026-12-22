import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings › Mac app")
struct MacAppSettingsViewModelTests {
    let item = FakeLoginItem()
    let keys = FakeKeyCapture()
    let settings: MacAppSettings
    let viewModel: MacAppSettingsViewModel

    /// Builds the section over a fake login item and key capture, with empty defaults.
    init() {
        settings = MacAppSettings(defaults: makeTestDefaults(), loginItem: item)
        viewModel = MacAppSettingsViewModel(settings: settings, keys: keys)
    }

    @Test("Launch at login switches, asks for approval, and explains a failure")
    func launchAtLogin() {
        #expect(!viewModel.launchAtLogin)
        item.statusAfterRegister = .requiresApproval
        viewModel.launchAtLogin = true
        #expect(viewModel.launchAtLogin)
        #expect(viewModel.needsApproval)
        viewModel.openLoginItems()
        #expect(item.calls.last == "openSystemSettings")

        item.fails = true
        viewModel.launchAtLogin = false
        #expect(viewModel.errorMessage?.hasPrefix("Couldn’t change Launch at login") == true)
    }

    @Test("Can't change launch at login when macOS can't find the app")
    func unavailable() {
        item.status = .unavailable
        viewModel.refresh()
        #expect(!viewModel.canChangeLaunchAtLogin)
    }

    @Test("Recording keeps a shortcut with a modifier and lets the old one go while listening")
    func record() {
        viewModel.quickAddEnabled = true
        #expect(viewModel.recorderTitle == "Record Shortcut")
        #expect(viewModel.recorderAccessibilityValue == "None")
        viewModel.toggleRecording()
        #expect(viewModel.isRecording)
        #expect(viewModel.recorderTitle == "Type shortcut…")
        #expect(settings.isHotKeyPaused)

        #expect(keys.press(KeyPress(keyCode: 14, modifiers: [.shift], characters: "e")))
        #expect(viewModel.isRecording)
        #expect(viewModel.recorderHint?.hasPrefix("Use at least one of ⌘, ⌃ or ⌥") == true)

        keys.press(KeyPress(keyCode: 49, modifiers: [.control, .option], characters: " "))
        #expect(!viewModel.isRecording)
        #expect(!keys.isListening)
        #expect(viewModel.recorderHint == nil)
        #expect(viewModel.recorderTitle == "⌃⌥Space")
        #expect(settings.activeHotKey?.displayText == "⌃⌥Space")
    }

    @Test("Esc keeps the old shortcut; Delete and Clear remove it")
    func cancelAndClear() {
        viewModel.quickAddEnabled = true
        settings.shortcut = KeyShortcut(keyCode: 14, modifiers: [.command, .shift], key: "E")

        viewModel.startRecording()
        keys.press(KeyPress(keyCode: 53))
        #expect(!viewModel.isRecording)
        #expect(viewModel.shortcutText == "⇧⌘E")

        viewModel.startRecording()
        keys.press(KeyPress(keyCode: 51))
        #expect(!viewModel.isRecording)
        #expect(viewModel.shortcutText == nil)

        settings.shortcut = KeyShortcut(keyCode: 14, modifiers: [.command, .shift], key: "E")
        viewModel.startRecording()
        viewModel.clearShortcut()
        #expect(!viewModel.isRecording)
        #expect(!viewModel.hasShortcut)
        #expect(!settings.isHotKeyPaused)
    }

    @Test("The recorder needs quick add on, and turning it off stops recording")
    func needsQuickAdd() {
        viewModel.startRecording()
        #expect(!viewModel.isRecording)
        #expect(keys.starts == 0)

        viewModel.quickAddEnabled = true
        viewModel.startRecording()
        viewModel.quickAddEnabled = false
        #expect(!viewModel.isRecording)
        #expect(!keys.isListening)
        #expect(!viewModel.handle(KeyPress(keyCode: 0, modifiers: [.command], characters: "a")))
    }
}
