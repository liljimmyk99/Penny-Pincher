import SwiftUI

@main
struct PennyPincherApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    /// nil under unit tests, which run inside the app.
    @State private var container: AppContainer? = AppContainer.isRunningTests ? nil : AppContainer.live()

    /// Shown while Settings › Mac app's switch is on; removing the item from
    /// the menu bar (⌘-drag) turns the switch off.
    private var quickAddInserted: Binding<Bool> {
        Binding(
            get: { container?.macApp.quickAddEnabled ?? false },
            set: { container?.macApp.quickAddEnabled = $0 }
        )
    }

    var body: some Scene {
        Window("app.name", id: "main") {
            if let container {
                RootView(viewModel: container.root)
            }
        }
        .defaultSize(width: 1100, height: 720)
        .commands { AppCommands(main: container?.main) }

        Settings {
            if let container {
                SettingsView(viewModel: container.settings)
            }
        }

        // Settings › Mac app's "Menu bar quick add" (#262): the month's left
        // over and a popover (#348) whose Add entry, like the global shortcut,
        // opens quick add in a panel (App/QuickAddPanel.swift).
        MenuBarExtra(isInserted: quickAddInserted) {
            if let container {
                MenuBarView(viewModel: container.menuBar)
            }
        } label: {
            MenuBarLabel(text: container?.menuBar.labelText)
        }
        .menuBarExtraStyle(.window)
    }
}
