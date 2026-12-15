import AppKit

/// Dark only (root AGENTS.md §10, #247): every window, the Settings window
/// included, uses the dark appearance. There is no appearance setting.
final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApplication.shared.appearance = NSAppearance(named: .darkAqua)
    }

    /// With the menu bar item on (#348), closing the window keeps the app (and
    /// the item) running, so the popover's Open Penny Pincher can bring it back.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        !UserDefaults.standard.bool(forKey: MacAppSettings.quickAddKey)
    }
}
