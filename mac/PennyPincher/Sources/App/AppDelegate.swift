import AppKit

/// Dark only (root AGENTS.md §10, #247): every window, the Settings window
/// included, uses the dark appearance. There is no appearance setting.
final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApplication.shared.appearance = NSAppearance(named: .darkAqua)
    }
}
