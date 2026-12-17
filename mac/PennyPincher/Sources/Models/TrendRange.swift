/// A saved trend's time range (`TrendRange`): the last 3, 6, 12 or 24 months
/// ending with the current month, all time, or since `SavedTrend.sinceDate`.
enum TrendRange: String, CaseIterable, Identifiable, Equatable, Hashable, Sendable {
    case last3 = "last_3"
    case last6 = "last_6"
    case last12 = "last_12"
    case last24 = "last_24"
    case all
    case since

    var id: String { rawValue }

    /// How many months a "last N months" range covers; nil for all time and since a date.
    var months: Int? {
        switch self {
        case .last3: 3
        case .last6: 6
        case .last12: 12
        case .last24: 24
        case .all, .since: nil
        }
    }
}
