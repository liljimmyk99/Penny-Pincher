import SwiftUI

extension LayoutSectionView {
    /// The section appeared: loads the preferences.
    func load() async {
        await viewModel.load()
    }
}
