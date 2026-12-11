import SwiftUI

extension LayoutSectionView {
    func load() async {
        await viewModel.load()
    }
}
