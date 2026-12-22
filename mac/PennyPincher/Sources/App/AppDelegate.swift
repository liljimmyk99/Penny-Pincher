import AppKit

/// Dark only (root AGENTS.md §10, #247): every window, the Settings window
/// included, uses the dark appearance. There is no appearance setting.
final class AppDelegate: NSObject, NSApplicationDelegate {
    /// Makes the whole app dark before any window opens.
    /// - Parameter notification: Unused.
    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApplication.shared.appearance = NSAppearance(named: .darkAqua)
    }

    /// With the menu bar item on (#348), closing the window keeps the app (and
    /// the item) running, so the popover's Open Penny Pincher can bring it back.
    /// - Parameter sender: Unused.
    /// - Returns: True, so closing the last window quits, unless the menu bar item is on.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        !UserDefaults.standard.bool(forKey: MacAppSettings.quickAddKey)
    }
}
