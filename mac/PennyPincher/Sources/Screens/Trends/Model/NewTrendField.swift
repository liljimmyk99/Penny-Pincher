/// The New Trend sheet's fields that can show an error.
enum NewTrendField: Hashable {
    case name
    /// The merchant, category or note text, whichever the trend matches by.
    case value
    /// The narrowing category (merchant and note trends).
    case filter
    /// The "since" date of a Since a date range.
    case since
}
