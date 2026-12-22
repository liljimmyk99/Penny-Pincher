import Foundation

/// A result as the entry the month view's editors take (they use only what the search returns).
extension SearchEntry {
    /// An expense or refund as a result, for a merchant's transactions in Settings.
    /// - Parameter expense: The expense.
    init(expense: Expense) {
        self.init(kind: .expense, entryID: expense.id, date: expense.date, note: expense.note ?? "", confirmed: expense.confirmed,
                  categoryID: expense.categoryID, merchant: expense.merchant.name, amountCents: expense.amountCents,
                  refundedExpenseID: expense.refundedExpenseID, merchantID: expense.merchant.id)
    }

    var expense: Expense {
        Expense(id: entryID, date: date, amountCents: amountCents ?? 0, categoryID: categoryID ?? "",
                merchant: Merchant(id: merchantID ?? "", name: merchant ?? ""), note: note.isEmpty ? nil : note,
                refundedExpenseID: refundedExpenseID, refundedTotalCents: 0, lastRefundDate: nil,
                confirmed: confirmed, templateApplyID: nil)
    }

    var incomeEntry: IncomeEntry {
        IncomeEntry(id: entryID, date: date, incomeSourceID: incomeSourceID ?? "", grossCents: grossCents ?? 0,
                    grossTaxableCents: grossTaxableCents ?? 0, netCents: netCents ?? 0,
                    note: note.isEmpty ? nil : note, confirmed: confirmed, templateApplyID: nil)
    }
}
