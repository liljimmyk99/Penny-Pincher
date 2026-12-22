import SwiftUI

extension PreferencesSectionView {
    /// The section appeared: loads the preferences.
    func load() async {
        await viewModel.load()
    }
}
