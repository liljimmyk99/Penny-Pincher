import SwiftUI

/// One section in the Settings sidebar.
struct SettingsSidebarRow: View {
    let section: SettingsSection

    var body: some View {
        Label(String(localized: section.title), systemImage: section.symbol)
            .tag(section)
    }
}
