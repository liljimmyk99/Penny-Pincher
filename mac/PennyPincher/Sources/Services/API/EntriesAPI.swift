/// Expenses, refunds, income entries and merchant autocomplete.
protocol EntriesAPI: Sendable {
    /// Case-insensitive prefix search, sorted by name.
    /// - Parameter prefix: The start of the name.
    /// - Returns: The first few matches, each with its entry count and usual category, for
    ///   autocomplete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func merchants(prefix: String) async throws(APIError) -> [Merchant]
    /// Every merchant (every page), sorted by name.
    /// - Returns: The merchants, without entry counts.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func allMerchants() async throws(APIError) -> [Merchant]

    /// Expenses and refunds, newest first. Reads every page.
    /// - Parameter query: The month or date range, optionally one merchant or one kind.
    /// - Returns: The matching expenses and refunds.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func expenses(_ query: ExpenseQuery) async throws(APIError) -> [Expense]
    /// Reads one expense or refund.
    /// - Parameter id: Its id.
    /// - Returns: The expense, with its linked refunds' total.
    /// - Throws: `APIError`, with `not_found` when it is gone.
    func expense(id: String) async throws(APIError) -> Expense
    /// All or nothing; a failure's `details` name the item (`items[2].amount_cents`).
    /// - Parameter drafts: The expenses and refunds to add.
    /// - Returns: The saved entries, in the same order.
    /// - Throws: `APIError` when any item is refused or the server can't be reached; nothing is
    ///   saved then.
    func createExpenses(_ drafts: [ExpenseDraft]) async throws(APIError) -> [Expense]
    /// Changes some fields of an expense or refund. This also confirms it unless `confirmed` is
    /// false.
    /// - Parameters:
    ///   - id: The entry to change.
    ///   - changes: The fields to set; nil ones stay.
    /// - Returns: The updated entry.
    /// - Throws: `APIError`, with `has_linked_refunds` when the amount would turn an expense with
    ///   refunds into a refund.
    func updateExpense(id: String, _ changes: ExpenseChanges) async throws(APIError) -> Expense
    /// Its refunds stay, unlinked.
    /// - Parameter id: The expense or refund to delete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteExpense(id: String) async throws(APIError)

    /// Replaces an expense's labels without confirming it. Refunds are refused.
    /// - Parameters:
    ///   - expenseID: The expense.
    ///   - labelIDs: Every label it should carry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func setExpenseLabels(expenseID: String, labelIDs: [String]) async throws(APIError)

    /// The month's income entries (every page), newest first.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The entries from every source.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func incomeEntries(month: String) async throws(APIError) -> [IncomeEntry]
    /// Adds one income entry.
    /// - Parameter draft: The entry, with amounts in integer cents.
    /// - Returns: The saved entry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createIncomeEntry(_ draft: IncomeEntryDraft) async throws(APIError) -> IncomeEntry
    /// Changes some fields of an income entry. This also confirms it unless `confirmed` is false.
    /// - Parameters:
    ///   - id: The entry to change.
    ///   - changes: The fields to set; nil ones stay.
    /// - Returns: The updated entry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateIncomeEntry(id: String, _ changes: IncomeEntryChanges) async throws(APIError) -> IncomeEntry
    /// Deletes an income entry.
    /// - Parameter id: The entry to delete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteIncomeEntry(id: String) async throws(APIError)

    /// Confirms every unconfirmed expense and income entry in the month.
    /// - Parameter month: `YYYY-MM`.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func confirmAll(month: String) async throws(APIError)
}

/// What the entry screens need: their pickers come from `CategoriesAPI`.
typealias LedgerAPI = CategoriesAPI & EntriesAPI & TemplatesAPI & SummariesAPI & TrendsAPI & ExportAPI & ImportsAPI & SettingsAPI & MerchantsAPI & SearchAPI
