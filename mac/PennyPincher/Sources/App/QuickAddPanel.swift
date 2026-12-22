import AppKit
import SwiftUI

/// The quick add form in a small floating panel, opened by the global
/// shortcut. SwiftUI can't open a `MenuBarExtra` from code, so the shortcut
/// shows the same view (and view model) here instead. The panel doesn't
/// activate the app, so the main window stays where it is; it takes the
/// keyboard, floats over every Space and closes with Esc or its close button.
@MainActor
final class QuickAddPanel {
    private let viewModel: QuickAddViewModel
    private var panel: NSPanel?

    /// Creates the controller; the panel itself is made the first time it shows.
    /// - Parameter viewModel: The quick add form's view model, shared with the menu bar.
    init(viewModel: QuickAddViewModel) {
        self.viewModel = viewModel
    }

    /// Shows the panel and gives it the keyboard, centred if it wasn't already open, and refreshes
    /// the form.
    func show() {
        let panel = panel ?? makePanel()
        self.panel = panel
        if !panel.isVisible { panel.center() }
        panel.makeKeyAndOrderFront(nil)
        Task { await viewModel.appeared() }
    }

    /// Closes the panel and keeps it for next time.
    func close() {
        panel?.close()
    }

    /// Builds the floating panel that hosts `QuickAddView` and sizes itself to it.
    /// - Returns: The panel, not yet shown.
    private func makePanel() -> NSPanel {
        let panel = QuickAddNSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 360, height: 320),
            styleMask: [.titled, .closable, .fullSizeContentView, .nonactivatingPanel],
            backing: .buffered, defer: true
        )
        panel.title = String(localized: "quickAdd.title")
        panel.titlebarAppearsTransparent = true
        panel.titleVisibility = .hidden
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = false
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let host = NSHostingController(rootView: QuickAddView(viewModel: viewModel))
        host.sizingOptions = [.preferredContentSize]
        panel.contentViewController = host
        return panel
    }
}

/// Takes the keyboard without activating the app, and closes on Esc.
private final class QuickAddNSPanel: NSPanel {
    override var canBecomeKey: Bool { true }

    /// Closes the panel when Esc is pressed.
    /// - Parameter sender: Unused.
    override func cancelOperation(_ sender: Any?) {
        close()
    }
}
