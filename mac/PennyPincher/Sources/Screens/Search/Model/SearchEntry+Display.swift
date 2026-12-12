import Foundation

extension SearchEntry {
    var dateText: String { CalendarDate.shortDate(date) }

    /// The merchant of an expense, the source of an income entry.
    var whoText: String { (kind == .expense ? merchant : incomeSourceName) ?? "" }

    /// An expense's amount (a refund shows its minus sign); an income entry's net.
    var amountText: String { Money.format(kind == .expense ? (amountCents ?? 0) : (netCents ?? 0)) }

    /// Gross beneath an income entry's net.
    var grossText: String? { kind == .income ? grossCents.map { Money.format($0) } : nil }

    /// For VoiceOver: "Corner Market, Mar 4".
    var accessibilityName: String { "\(whoText), \(dateText)" }
}
