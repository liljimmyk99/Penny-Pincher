#if DEBUG
import SwiftUI

#Preview("Custom trends", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends())
    }
    .frame(width: 1100, height: 820)
}

#Preview("No saved trends", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(empty: true))
    }
    .frame(width: 900, height: 500)
}

#Preview("By category", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(.byCategory))
    }
    .frame(width: 1100, height: 1000)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(failing: true))
    }
    .frame(width: 800, height: 500)
}

#Preview("New trend", traits: .dark) {
    NewTrendSheet(viewModel: PreviewData.newTrend(), onSave: {}, onCancel: {})
}
#endif
