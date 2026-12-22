extension APIClient: EntriesAPI {
    /// The largest page the API serves.
    private static let pageSize = 1000
    private static let merchantSuggestions = 8

    /// Finds up to eight merchants for autocomplete, with entry counts and usual categories.
    /// - Parameter prefix: The start of the name, in any case.
    /// - Returns: The matches, sorted by name.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func merchants(prefix: String) async throws(APIError) -> [Merchant] {
        try await perform {
            try await client.listMerchants(query: .init(
                q: prefix, includeCounts: true, limit: Self.merchantSuggestions
            ))
                .ok.body.json.items.map(Merchant.init)
        }
    }

    /// Reads every merchant, following the pages to the end.
    /// - Returns: The merchants, sorted by name.
    /// - Throws: `APIError` when any page fails; the pages already read are dropped.
    func allMerchants() async throws(APIError) -> [Merchant] {
        var items: [Merchant] = []
        var cursor: String?
        repeat {
            let page = cursor
            let body = try await perform {
                try await client.listMerchants(query: .init(limit: Self.pageSize, cursor: page)).ok.body.json
            }
            items += body.items.map(Merchant.init)
            cursor = body.nextCursor
        } while cursor != nil
        return items
    }

    /// Lists expenses and refunds, following the pages to the end.
    /// - Parameter query: The month or date range, optionally one merchant or one kind.
    /// - Returns: The entries, newest first.
    /// - Throws: `APIError` when any page fails; the pages already read are dropped.
    func expenses(_ query: ExpenseQuery) async throws(APIError) -> [Expense] {
        var items: [Expense] = []
        var cursor: String?
        repeat {
            let page = cursor
            let body = try await perform {
                try await client.listExpenses(query: .init(
                    month: query.month,
                    from: query.from,
                    to: query.to,
                    merchantId: query.merchantID,
                    _type: query.kind.flatMap { Components.Schemas.ExpenseType(rawValue: $0.rawValue) },
                    limit: Self.pageSize,
                    cursor: page
                )).ok.body.json
            }
            items += body.items.map(Expense.init)
            cursor = body.nextCursor
        } while cursor != nil
        return items
    }

    /// Reads one expense or refund (`GET /v1/expenses/{id}`).
    /// - Parameter id: Its id.
    /// - Returns: The expense.
    /// - Throws: `APIError`, with `not_found` when it is gone.
    func expense(id: String) async throws(APIError) -> Expense {
        try await perform { Expense(try await client.getExpense(path: .init(id: id)).ok.body.json) }
    }

    /// Adds several expenses at once (`POST /v1/expenses/batch`), all or nothing. They are saved as
    /// confirmed.
    /// - Parameter drafts: The expenses and refunds to add.
    /// - Returns: The saved entries, in the same order.
    /// - Throws: `APIError` whose `details` name the items at fault.
    func createExpenses(_ drafts: [ExpenseDraft]) async throws(APIError) -> [Expense] {
        try await perform {
            try await client.createExpensesBatch(body: .json(.init(items: drafts.map(\.schema))))
                .created.body.json.items.map(Expense.init)
        }
    }

    /// Changes an expense or refund; the `PATCH` sends only the fields that are set.
    /// - Parameters:
    ///   - id: The entry to change.
    ///   - changes: The fields to set.
    /// - Returns: The updated entry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateExpense(id: String, _ changes: ExpenseChanges) async throws(APIError) -> Expense {
        try await perform {
            Expense(try await client.updateExpense(path: .init(id: id), body: .json(changes.schema)).ok.body.json)
        }
    }

    /// Deletes an expense or refund; the server unlinks its refunds.
    /// - Parameter id: The entry to delete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteExpense(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteExpense(path: .init(id: id)).noContent }
    }

    /// Lists a month's income entries, following the pages to the end.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The entries, newest first.
    /// - Throws: `APIError` when any page fails; the pages already read are dropped.
    func incomeEntries(month: String) async throws(APIError) -> [IncomeEntry] {
        var items: [IncomeEntry] = []
        var cursor: String?
        repeat {
            let page = cursor
            let body = try await perform {
                try await client.listIncomeEntries(query: .init(month: month, limit: Self.pageSize, cursor: page))
                    .ok.body.json
            }
            items += body.items.map(IncomeEntry.init)
            cursor = body.nextCursor
        } while cursor != nil
        return items
    }

    /// Adds an income entry, saved as confirmed.
    /// - Parameter draft: The entry to add.
    /// - Returns: The saved entry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createIncomeEntry(_ draft: IncomeEntryDraft) async throws(APIError) -> IncomeEntry {
        try await perform {
            IncomeEntry(try await client.createIncomeEntry(body: .json(draft.schema)).created.body.json)
        }
    }

    /// Changes an income entry; the `PATCH` sends only the fields that are set.
    /// - Parameters:
    ///   - id: The entry to change.
    ///   - changes: The fields to set.
    /// - Returns: The updated entry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateIncomeEntry(id: String, _ changes: IncomeEntryChanges) async throws(APIError) -> IncomeEntry {
        try await perform {
            IncomeEntry(try await client.updateIncomeEntry(path: .init(id: id), body: .json(changes.schema)).ok.body.json)
        }
    }

    /// Deletes an income entry.
    /// - Parameter id: The entry to delete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteIncomeEntry(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteIncomeEntry(path: .init(id: id)).noContent }
    }

    /// Confirms everything unconfirmed in a month.
    /// - Parameter month: `YYYY-MM`.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func confirmAll(month: String) async throws(APIError) {
        try await perform { _ = try await client.confirmAllInMonth(path: .init(month: month)).ok }
    }
}
