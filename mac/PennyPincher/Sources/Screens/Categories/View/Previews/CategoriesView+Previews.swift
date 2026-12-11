#if DEBUG
import SwiftUI

#Preview("Loaded", traits: .dark) {
    NavigationStack {
        CategoriesView(viewModel: PreviewData.categories())
    }
    .frame(width: 900, height: 700)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        CategoriesView(viewModel: PreviewData.categories(failing: true))
    }
    .frame(width: 900, height: 500)
}
#endif
