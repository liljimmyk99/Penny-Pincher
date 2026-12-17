/// An income entry as the income table shows it.
struct IncomeRow: Identifiable, Equatable {
    var id: String
    var date: String
    var dateText: String
    var source: String
    var label: String
    var grossText: String
    var taxableText: String
    var netText: String
    /// For sorting the Transactions table; Summary rows leave them out.
    var grossCents = 0
    var netCents = 0
    var taxRateText: String
    var isUnconfirmed: Bool
}
