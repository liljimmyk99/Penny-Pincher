#if DEBUG
import SwiftUI

#Preview("Year", traits: .dark) {
    NavigationStack {
        YearlyView(viewModel: PreviewData.yearly())
    }
    .frame(width: 1000, height: 900)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        YearlyView(viewModel: PreviewData.yearly(failing: true))
    }
    .frame(width: 800, height: 500)
}
#endif
