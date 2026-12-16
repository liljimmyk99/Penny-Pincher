/// A delete waiting for confirmation: what its dry run said would go, and the target it was asked for.
struct PendingDeletion: Equatable, Sendable {
    var target: BulkEditTarget
    var summary: BulkDeletion

    /// Counts and totals per type, refunds that lose their link, and that it can be undone.
    var message: String {
        var lines: [String] = []
        if summary.expenseCount > 0 {
            lines.append(String(localized: "search.delete.expenses \(summary.expenseCount) \(Money.format(summary.expenseCents))"))
        }
        if summary.refundCount > 0 {
            lines.append(String(localized: "search.delete.refunds \(summary.refundCount) \(Money.format(summary.refundCents))"))
        }
        if summary.incomeCount > 0 {
            lines.append(String(localized: """
            search.delete.income \(summary.incomeCount) \(Money.format(summary.grossCents)) \
            \(Money.format(summary.grossTaxableCents)) \(Money.format(summary.netCents))
            """))
        }
        if summary.unlinkedRefunds > 0 {
            lines.append(String(localized: "search.delete.unlinked \(summary.unlinkedRefunds)"))
        }
        lines.append(String(localized: "search.delete.undoable"))
        return lines.joined(separator: "\n")
    }
}
