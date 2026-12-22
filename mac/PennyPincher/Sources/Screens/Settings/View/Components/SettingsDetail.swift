import SwiftUI

/// The selected Settings section, or a sign-in hint for one that needs an account.
struct SettingsDetail: View {
    let viewModel: SettingsViewModel

    var body: some View {
        Group {
            if viewModel.isLocked(viewModel.detailSection) {
                SignInRequiredView()
            } else {
                switch viewModel.detailSection {
                case .account:
                    if let account = viewModel.account { AccountSectionView(viewModel: account) }
                case .preferences:
                    if let preferences = viewModel.preferences { PreferencesSectionView(viewModel: preferences) }
                case .shortcuts:
                    ShortcutsSectionView()
                case .categories:
                    if let categories = viewModel.categories { CategoriesView(viewModel: categories) }
                case .merchants:
                    if let merchants = viewModel.merchants { MerchantsSectionView(viewModel: merchants) }
                case .templates:
                    if let templates = viewModel.templates { TemplatesSectionView(viewModel: templates) }
                case .data:
                    if let data = viewModel.data { DataSectionView(viewModel: data) }
                case .layout:
                    if let layout = viewModel.layout { LayoutSectionView(viewModel: layout) }
                case .macApp:
                    if let macApp = viewModel.macApp { MacAppSectionView(viewModel: macApp) }
                case .server:
                    ServerSectionView(viewModel: viewModel.server)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .navigationTitle(Text(viewModel.detailSection.title))
    }
}
