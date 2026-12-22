import SwiftUI

/// One label's spending on Summary or Yearly, ready to show.
struct LabelSpending: Identifiable, Equatable {
    /// A bar of the yearly chart.
    struct Month: Identifiable, Equatable {
        var id: String
        var title: String
        var cents: Int
    }

    var id: String
    var name: String
    var totalText: String
    /// "25% of spending", or nil.
    var detailText: String?
    /// The change from last month; nil on Yearly or when the comparison is off.
    var change: Change?
    var categories: [RankedBarItem]
    var months: [Month] = []

    /// One category's bar under a label.
    /// - Parameters:
    ///   - total: The label's figures for the category.
    ///   - name: The category's name.
    ///   - hex: The category's colour, `#RRGGBB` or nil.
    ///   - isSaving: Whether it is a Saving category.
    /// - Returns: The bar.
    static func bar(_ total: LabelCategoryTotal, name: String, hex: String?, isSaving: Bool) -> RankedBarItem {
        RankedBarItem(
            id: total.categoryID, name: name, valueCents: total.totalCents,
            color: ChartPalette.color(isSaving: isSaving, hex: hex, id: total.categoryID), isSaving: isSaving,
            amountText: Money.format(total.totalCents), detailText: nil, change: nil,
            accessibilityLabel: "\(name) \(Money.format(total.totalCents))")
    }
}
