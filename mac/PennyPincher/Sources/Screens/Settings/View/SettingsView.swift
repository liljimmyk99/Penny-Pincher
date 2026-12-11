import SwiftUI

/// The Settings window (⌘,): sections in a System Settings–style sidebar.
struct SettingsView: View {
    @Bindable var viewModel: SettingsViewModel

    var body: some View {
        NavigationSplitView {
            List(viewModel.sections, selection: $viewModel.selection) { section in
                SettingsSidebarRow(section: section)
            }
            .navigationSplitViewColumnWidth(min: 210, ideal: 220, max: 260)
            .toolbar(removing: .sidebarToggle)
        } detail: {
            SettingsDetail(viewModel: viewModel)
                .id(viewModel.formats)
                .safeAreaInset(edge: .top, spacing: 0) {
                    if viewModel.server.isOffline {
                        OfflineBanner(onRetry: checkServer)
                    }
                }
        }
        .frame(minWidth: 780, minHeight: 540)
        .task(appeared)
    }
}
