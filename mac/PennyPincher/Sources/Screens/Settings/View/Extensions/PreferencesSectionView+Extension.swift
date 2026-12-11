import SwiftUI

extension PreferencesSectionView {
    func load() async {
        await viewModel.load()
    }
}
