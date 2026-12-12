import Foundation
@testable import PennyPincher

/// Generic search results for tests.
enum SearchFixtures {
    static func expense(_ n: Int, merchant: String = "Shop", amount: Int = 1_000, date: String = "2026-03-04") -> SearchEntry {
        SearchEntry(kind: .expense, entryID: "e\(n)", date: date, note: "note \(n)", confirmed: true, categoryID: "c1",
                    merchant: merchant, amountCents: amount)
    }

    static func income(_ n: Int, date: String = "2026-03-01") -> SearchEntry {
        SearchEntry(kind: .income, entryID: "i\(n)", date: date, note: "", confirmed: true, incomeSourceID: "s1",
                    incomeSourceName: "Job", grossCents: 5_000, grossTaxableCents: 4_000, netCents: 3_500)
    }

    static func entries(expenses: Int, income: Int = 0) -> [SearchEntry] {
        (0..<expenses).map { expense($0) } + (0..<income).map { Self.income($0) }
    }
}
