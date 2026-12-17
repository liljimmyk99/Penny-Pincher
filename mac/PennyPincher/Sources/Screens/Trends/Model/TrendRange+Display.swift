import Foundation

extension TrendRange {
    /// The New Trend sheet's "Time range" choices, and the detail pill.
    var title: LocalizedStringResource {
        switch self {
        case .last3: "trends.range.last3"
        case .last6: "trends.range.last6"
        case .last12: "trends.range.last12"
        case .last24: "trends.range.last24"
        case .all: "trends.range.all"
        case .since: "trends.range.since"
        }
    }
}
