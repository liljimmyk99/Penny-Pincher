#if DEBUG
import SwiftUI

#Preview("Account", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.account))
}

#Preview("Account · sessions failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.account, failing: true))
}

#Preview("Preferences", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.preferences))
}

#Preview("Preferences · save failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.preferences, failing: true))
}

#Preview("Categories & income", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.categories))
}

#Preview("Categories & income · load failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.categories, failing: true))
}

#Preview("Merchants", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.merchants))
}

#Preview("Merchants · none yet", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.merchants, empty: true))
}

#Preview("Merchants · load failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.merchants, failing: true))
}

#Preview("Merge merchants", traits: .dark) {
    MergeMerchantsSheet(viewModel: PreviewData.merging(), onMerge: {}, onCancel: {})
}

#Preview("Delete merchant", traits: .dark) {
    MerchantsSectionView(viewModel: PreviewData.deletingMerchant())
}

#Preview("Templates", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.templates))
}

#Preview("Templates · none yet", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.templates, empty: true))
}

#Preview("Templates · load failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.templates, failing: true))
}

#Preview("Data", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.data))
}

#Preview("Data · history failed", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.data, failing: true))
}

#Preview("Delete all data", traits: .dark) {
    DeleteAllDataSheet(text: .constant("DELE"), error: nil, isDeleting: false, canDelete: false,
                       onEdited: {}, onDelete: {}, onCancel: {})
}

#Preview("Layout", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.layout))
}

#Preview("Mac app", traits: .dark) {
    SettingsView(viewModel: PreviewData.macAppSettingsWindow())
}

#Preview("Mac app · needs approval", traits: .dark) {
    SettingsView(viewModel: PreviewData.macAppSettingsWindow(loginItem: .requiresApproval))
}

#Preview("Mac app · signed out", traits: .dark) {
    SettingsView(viewModel: PreviewData.macAppSettingsWindow(signedIn: false))
}

#Preview("Server", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.server))
}

#Preview("Server · unreachable", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.server, reachable: false))
}

#Preview("Signed out", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.account, signedIn: false))
}
#endif
