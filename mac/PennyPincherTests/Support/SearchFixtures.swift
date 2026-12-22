import Foundation
@testable import PennyPincher

/// Generic search results for tests.
enum SearchFixtures {
    /// A confirmed expense with the note "note n".
    /// - Parameters:
    ///   - n: Makes its id: `e` and the number.
    ///   - merchant: The merchant's name.
    ///   - amount: Integer cents.
    ///   - date: `YYYY-MM-DD`.
    /// - Returns: The entry.
    static func expense(_ n: Int, merchant: String = "Shop", amount: Int = 1_000, date: String = "2026-03-04") -> SearchEntry {
        SearchEntry(kind: .expense, entryID: "e\(n)", date: date, note: "note \(n)", confirmed: true, categoryID: "c1",
                    merchant: merchant, amountCents: amount)
    }

    /// A confirmed income entry without a note.
    /// - Parameters:
    ///   - n: Makes its id: `i` and the number.
    ///   - date: `YYYY-MM-DD`.
    /// - Returns: The entry.
    static func income(_ n: Int, date: String = "2026-03-01") -> SearchEntry {
        SearchEntry(kind: .income, entryID: "i\(n)", date: date, note: "", confirmed: true, incomeSourceID: "s1",
                    incomeSourceName: "Job", grossCents: 5_000, grossTaxableCents: 4_000, netCents: 3_500)
    }

    /// Expenses followed by income entries, each numbered from 0.
    /// - Parameters:
    ///   - expenses: How many expenses.
    ///   - income: How many income entries.
    /// - Returns: The entries.
    static func entries(expenses: Int, income: Int = 0) -> [SearchEntry] {
        (0..<expenses).map { expense($0) } + (0..<income).map { Self.income($0) }
    }
}
