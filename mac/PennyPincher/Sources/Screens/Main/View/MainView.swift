import SwiftUI

/// The signed-in window: sidebar plus the selected screen.
struct MainView: View {
    @Bindable var viewModel: MainViewModel
    @Environment(\.openSettings) var openSettings

    var body: some View {
        NavigationSplitView(columnVisibility: $viewModel.columnVisibility) {
            SidebarList(items: viewModel.sidebarItems, selection: $viewModel.selection)
                .navigationSplitViewColumnWidth(min: 200, ideal: 220, max: 300)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    AccountMenu(
                        viewModel: viewModel,
                        onExport: openExport,
                        onAdminDashboard: openAdminDashboard,
                        onChangePassword: openChangePassword,
                        onSignOut: signOut
                    )
                    .padding(10)
                }
        } detail: {
            ScreenDetail(item: viewModel.detailItem, workspace: viewModel.workspace)
                .id(viewModel.formats)
                .environment(\.showsUnconfirmed, viewModel.showsUnconfirmed)
                .environment(\.calendar, viewModel.formats.calendar())
                .safeAreaInset(edge: .top, spacing: 0) {
                    if let banner = viewModel.importBanner {
                        ImportBanner(banner: banner, progress: viewModel.importProgress,
                                     onView: showImport, onDismiss: dismissImportBanner)
                    }
                }
                .task(resumeImport)
                .task(id: viewModel.account?.id, applyStartPreferences)
                .task(id: viewModel.viewedMonth, recordViewedMonth)
        }
        .onChange(of: viewModel.navigator.openRequests, showSettings)
        .confirmationDialog("menu.applyTemplate.title", isPresented: $viewModel.choosesTemplate,
                            titleVisibility: .visible) {
            ForEach(viewModel.applicableTemplates) { template in
                Button(template.name) { applyTemplate(template.id) }
            }
            Button("common.cancel", role: .cancel) {}
        }
        .sheet(isPresented: $viewModel.showsExport) {
            ExportSheet(viewModel: viewModel.exporter, onExport: export, onCancel: closeExport)
        }
        .sheet(isPresented: $viewModel.showsChangePassword) {
            if let changer = viewModel.passwordChanger {
                ChangePasswordView(viewModel: changer)
            }
        }
    }
}
