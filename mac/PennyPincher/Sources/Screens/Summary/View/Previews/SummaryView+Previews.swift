#if DEBUG
import SwiftUI

#Preview("Month", traits: .dark) {
    NavigationStack {
        SummaryView(viewModel: PreviewData.summary())
    }
    .frame(width: 1000, height: 820)
}

#Preview("Donut", traits: .dark) {
    let viewModel = PreviewData.summary()
    viewModel.chartMode = .donut
    return NavigationStack {
        SummaryView(viewModel: viewModel)
    }
    .frame(width: 1000, height: 820)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        SummaryView(viewModel: PreviewData.summary(failing: true))
    }
    .frame(width: 800, height: 500)
}
#endif
