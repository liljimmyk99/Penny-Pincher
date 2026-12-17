import Foundation

/// The search results' order (`SearchSort` and `SortOrder`, §6.16). The server sorts every match,
/// so as a table comparator it never reorders the rows itself; it only carries the column and direction.
struct SearchSort: SortComparator, Hashable, Sendable {
    enum Key: String, Hashable, Sendable {
        case date, name, category, note, amount
    }

    var key: Key
    var order: SortOrder

    /// Dates and amounts start largest (newest) first; text starts A to Z.
    init(_ key: Key, order: SortOrder? = nil) {
        self.key = key
        self.order = order ?? (key == .date || key == .amount ? .reverse : .forward)
    }

    static let newestFirst = SearchSort(.date)

    func compare(_ lhs: SearchEntry, _ rhs: SearchEntry) -> ComparisonResult { .orderedSame }
}
