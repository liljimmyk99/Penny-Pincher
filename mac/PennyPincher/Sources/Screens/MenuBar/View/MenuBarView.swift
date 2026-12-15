import SwiftUI

/// The menu bar popover: this month's totals and the app's quick actions.
struct MenuBarView: View {
    var viewModel: MenuBarViewModel
    @Environment(\.dismiss) var dismiss
    @Environment(\.openWindow) var openWindow
    @Environment(\.openSettings) var openSettings

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if viewModel.isSignedIn {
                MenuBarTotals(viewModel: viewModel)
            } else {
                MenuBarSignedOutView()
            }
            Divider()
            VStack(spacing: 2) {
                if viewModel.isSignedIn {
                    MenuBarActionButton(title: "menuBar.addEntry", key: "n", keyLabel: "⌘N", action: addEntry)
                }
                MenuBarActionButton(title: "menuBar.open", key: "o", keyLabel: "⌘O", action: openApp)
                if viewModel.isSignedIn {
                    MenuBarActionButton(title: "menuBar.settings", key: ",", keyLabel: "⌘,", action: openAppSettings)
                }
            }
            .padding(6)
            Divider()
            MenuBarActionButton(title: "menuBar.quit", key: "q", keyLabel: "⌘Q", action: quit)
                .padding(6)
        }
        .frame(width: 320)
        .task(appeared)
    }
}
