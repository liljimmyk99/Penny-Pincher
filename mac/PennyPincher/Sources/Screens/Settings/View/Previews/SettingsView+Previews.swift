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

#Preview("Layout", traits: .dark) {
    SettingsView(viewModel: PreviewData.settings(.layout))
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
