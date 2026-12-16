import SwiftUI

/// One category of a split trend: its total over the range and a sparkline
/// of its months.
struct TrendCategoryRow: Identifiable, Equatable {
    var id: String
    var name: String
    var color: Color
    var totalText: String
    /// One value per month, oldest first.
    var values: [Int]
    var accessibilityLabel: String
}
