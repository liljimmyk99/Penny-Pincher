import Foundation

/// A result as the entry the month view's editors take (they use only what the search returns).
extension SearchEntry {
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
