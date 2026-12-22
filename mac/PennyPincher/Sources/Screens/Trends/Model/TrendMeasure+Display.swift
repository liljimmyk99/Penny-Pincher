import Foundation

extension TrendMeasure {
    var title: LocalizedStringResource {
        switch self {
        case .amount: "trends.measure.amount"
        case .count: "trends.measure.count"
        }
    }

    /// "$1,234.56" for an amount in cents, "1,214" for a count in the person's grouping.
    /// - Parameter value: Cents or a count.
    /// - Returns: The text.
    func format(_ value: Int) -> String {
        self == .count ? Formats.current.count(value) : Money.format(value)
    }

    /// "+$12.00" / "−$3.50" for an amount, "+3" / "−2" for a count; zero has no sign.
    /// - Parameter value: The change, in cents or as a count.
    /// - Returns: The text.
    func formatSigned(_ value: Int) -> String {
        if self == .amount { return Money.format(value, showPlus: true) }
        return value > 0 ? "+\(Formats.current.count(value))" : Formats.current.count(value)
    }
}
