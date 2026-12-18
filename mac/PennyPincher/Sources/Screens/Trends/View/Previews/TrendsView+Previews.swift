#if DEBUG
import SwiftUI

#Preview("Custom trends", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends())
    }
    .frame(width: 1100, height: 820)
}

#Preview("Split by category", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(selecting: "tr3"))
    }
    .frame(width: 1100, height: 1100)
}

#Preview("Narrowed to a category", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(selecting: "tr4"))
    }
    .frame(width: 1100, height: 820)
}

#Preview("Since a date", traits: .dark) {
    NavigationStack {
        TrendsView(viewModel: PreviewData.trends(selecting: "tr5"))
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

#Preview("New trend · narrowed", traits: .dark) {
    NewTrendSheet(viewModel: PreviewData.newTrend { $0.filterCategoryID = "c1" }, onSave: {}, onCancel: {})
}

#Preview("New trend · since a date", traits: .dark) {
    NewTrendSheet(viewModel: PreviewData.newTrend { $0.range = .since }, onSave: {}, onCancel: {})
}

#Preview("Edit trend", traits: .dark) {
    NewTrendSheet(viewModel: PreviewData.newTrend(editing: SavedTrend(
        id: "tr4", name: "Corner Market fuel", matchType: .merchant, merchantID: "m1", categoryID: "c1",
        range: .last6, measure: .amount, sortOrder: 4)), onSave: {}, onCancel: {})
}
#endif
