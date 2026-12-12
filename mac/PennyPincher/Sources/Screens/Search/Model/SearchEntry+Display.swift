import Foundation

extension SearchEntry {
    var dateText: String { CalendarDate.shortDate(date) }

    /// The merchant of an expense, the source of an income entry.
    var whoText: String { (kind == .expense ? merchant : incomeSourceName) ?? "" }

    /// An expense's amount (a refund shows its minus sign); an income entry's net.
    var amountText: String { Money.format(kind == .expense ? (amountCents ?? 0) : (netCents ?? 0)) }

    /// Gross and gross taxable beneath an income entry's net.
    var grossText: String? {
        guard kind == .income else { return nil }
        return String(localized: "search.row.gross \(Money.format(grossCents ?? 0)) \(Money.format(grossTaxableCents ?? 0))")
    }

    /// For VoiceOver: "Corner Market, Mar 4".
    var accessibilityName: String { "\(whoText), \(dateText)" }
}
