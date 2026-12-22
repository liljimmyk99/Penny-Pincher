import Foundation
import OpenAPIRuntime

extension APIClient: SearchAPI {
    /// Reads one page of search results (`GET /v1/search`).
    /// - Parameters:
    ///   - filter: The text and filters.
    ///   - sort: The column and direction; the server sorts over every page.
    ///   - cursor: The last page's `nextCursor`, or nil for the first page.
    ///   - limit: How many entries a page holds.
    /// - Returns: The page, with counts per kind and the matching merchants.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func searchEntries(_ filter: SearchFilter, sort: SearchSort, cursor: String?, limit: Int) async throws(APIError) -> SearchPage {
        try await perform {
            let query = Operations.SearchEntries.Input.Query(
                q: filter.query.isEmpty ? nil : filter.query,
                _type: filter.kind.flatMap { .init(rawValue: $0.rawValue) },
                year: filter.year,
                month: filter.month,
                categoryId: filter.categoryID,
                sourceId: filter.sourceID,
                minAmountCents: filter.minAmountCents.map(Int64.init),
                maxAmountCents: filter.maxAmountCents.map(Int64.init),
                refundsOnly: filter.refundsOnly ? true : nil,
                labelId: filter.labelID,
                sort: .init(rawValue: sort.key.rawValue),
                order: sort.order == .forward ? .asc : .desc,
                limit: limit,
                cursor: cursor
            )
            return SearchPage(try await client.searchEntries(query: query).ok.body.json)
        }
    }

    /// Reads the latest bulk edits and deletes.
    /// - Returns: The history, newest first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listBulkEdits() async throws(APIError) -> BulkEditHistory {
        try await perform { BulkEditHistory(try await client.listBulkEdits().ok.body.json) }
    }

    /// Previews or applies a bulk edit.
    /// - Parameters:
    ///   - target: The entries, listed or by filter.
    ///   - changes: The fields to set; nil ones stay.
    ///   - dryRun: True only previews; nothing is written.
    /// - Returns: The entries before and after, the problems, and the stored batch when it was
    ///   applied.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try await perform {
            let body = Components.Schemas.BulkEditRequest(target: target.schema, changes: changes.schema, dryRun: dryRun)
            return BulkEditResult(try await client.applyBulkEdit(body: .json(body)).ok.body.json)
        }
    }

    /// Previews or applies a bulk delete, through the same route as an edit.
    /// - Parameters:
    ///   - target: The entries, listed or by filter.
    ///   - dryRun: True only counts what would go; nothing is written.
    /// - Returns: The counts and totals in `deletion`, and the stored batch when it was applied.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try await perform {
            let body = Components.Schemas.BulkEditRequest(target: target.schema, delete: true, dryRun: dryRun)
            return BulkEditResult(try await client.applyBulkEdit(body: .json(body)).ok.body.json)
        }
    }

    /// Undoes a bulk edit or delete.
    /// - Parameter id: The newest batch that is not undone.
    /// - Returns: How many entries were put back and skipped, and the new history.
    /// - Throws: `APIError`, with `not_latest_batch` when a newer batch comes first.
    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try await perform { BulkEditUndoResult(try await client.undoBulkEdit(path: .init(id: id)).ok.body.json) }
    }

    /// Repeats the batch undone last.
    /// - Parameter id: That batch.
    /// - Returns: How many entries were changed again and skipped, and the new history.
    /// - Throws: `APIError`, with `nothing_to_redo` when it can't be repeated.
    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try await perform { BulkEditUndoResult(try await client.redoBulkEdit(path: .init(id: id)).ok.body.json) }
    }
}

// MARK: Mapping

extension SearchEntry {
    /// Maps a search result. A missing note reads as empty.
    /// - Parameter schema: The API's entry; its expense fields or its income fields are set.
    init(_ schema: Components.Schemas.SearchEntry) {
        self.init(
            kind: SearchKind(rawValue: schema._type.rawValue) ?? .expense,
            entryID: schema.id,
            date: schema.date,
            note: schema.note ?? "",
            confirmed: schema.confirmed,
            categoryID: schema.categoryId,
            merchant: schema.merchant?.name,
            amountCents: schema.amountCents.map { Int($0) },
            incomeSourceID: schema.incomeSourceId,
            incomeSourceName: schema.incomeSourceName,
            grossCents: schema.grossCents.map { Int($0) },
            grossTaxableCents: schema.grossTaxableCents.map { Int($0) },
            netCents: schema.netCents.map { Int($0) },
            refundedExpenseID: schema.refundedExpenseId,
            merchantID: schema.merchant?.id
        )
    }
}

extension SearchPage {
    /// Maps a page of results.
    /// - Parameter schema: The API's result.
    init(_ schema: Components.Schemas.SearchResult) {
        self.init(
            items: schema.items.map(SearchEntry.init),
            nextCursor: schema.nextCursor,
            counts: SearchCounts(expenses: schema.counts.expenses, income: schema.counts.income, total: schema.counts.total),
            merchants: schema.merchants.map {
                SearchMerchant(id: $0.id, name: $0.name, entries: $0.entries, totalCents: Int($0.totalCents))
            }
        )
    }
}

extension BulkEditBatch {
    /// Maps a stored edit or delete.
    /// - Parameter schema: The API's batch.
    init(_ schema: Components.Schemas.BulkEditBatch) {
        self.init(id: schema.id, createdAt: schema.createdAt, fields: schema.fields,
                  entriesChanged: schema.entriesChanged, undone: schema.undone, isDelete: schema.action == .delete)
    }
}

extension BulkEditHistory {
    /// Maps the edit history.
    /// - Parameter schema: The API's history.
    init(_ schema: Components.Schemas.BulkEditHistory) {
        self.init(items: schema.items.map(BulkEditBatch.init), canUndo: schema.canUndo, canRedo: schema.canRedo)
    }
}

extension BulkEditValues {
    /// Maps an entry's values on one side of an edit. A missing note reads as empty.
    /// - Parameter schema: The API's values.
    init(_ schema: Components.Schemas.BulkEditEntryValues) {
        self.init(date: schema.date, note: schema.note ?? "", confirmed: schema.confirmed, categoryID: schema.categoryId,
                  merchant: schema.merchant, amountCents: schema.amountCents.map { Int($0) },
                  incomeSourceID: schema.incomeSourceId, grossCents: schema.grossCents.map { Int($0) },
                  grossTaxableCents: schema.grossTaxableCents.map { Int($0) }, netCents: schema.netCents.map { Int($0) },
                  labelIDs: schema.labelIds ?? [])
    }
}

extension BulkEditResult {
    /// Maps a preview or an applied edit.
    /// - Parameter schema: The API's result.
    init(_ schema: Components.Schemas.BulkEditResult) {
        self.init(
            dryRun: schema.dryRun, matched: schema.matched, changed: schema.changed, unchanged: schema.unchanged,
            createdMerchants: schema.createdMerchants,
            items: schema.items.map {
                BulkEditItem(kind: SearchKind(rawValue: $0._type.rawValue) ?? .expense, entryID: $0.id,
                             before: BulkEditValues($0.before), after: BulkEditValues($0.after))
            },
            problems: schema.problems.map {
                BulkEditProblem(kind: SearchKind(rawValue: $0._type.rawValue) ?? .expense, entryID: $0.id,
                                column: $0.column, code: $0.code, message: $0.message)
            },
            batch: schema.batch.map { BulkEditBatch($0.value1) },
            history: schema.history.map(BulkEditHistory.init),
            deletion: schema.deletion.map { BulkDeletion($0.value1) }
        )
    }
}

extension BulkDeletion {
    /// Maps what a bulk delete removes.
    /// - Parameter schema: The API's counts and totals.
    init(_ schema: Components.Schemas.BulkDeletion) {
        self.init(expenseCount: schema.expenseCount, expenseCents: Int(schema.expenseCents), refundCount: schema.refundCount,
                  refundCents: Int(schema.refundCents), incomeCount: schema.incomeCount, grossCents: Int(schema.grossCents),
                  grossTaxableCents: Int(schema.grossTaxableCents), netCents: Int(schema.netCents),
                  unlinkedRefunds: schema.unlinkedRefunds)
    }
}

extension BulkEditUndoResult {
    /// Maps what undo or redo did.
    /// - Parameter schema: The API's result.
    init(_ schema: Components.Schemas.BulkEditUndoResult) {
        self.init(restored: schema.restored, skipped: schema.skipped, history: BulkEditHistory(schema.history))
    }
}

extension SearchFilter {
    var schema: Components.Schemas.SearchFilter {
        .init(q: query.isEmpty ? nil : query, _type: kind.flatMap { .init(rawValue: $0.rawValue) }, year: year, month: month,
              categoryId: categoryID, sourceId: sourceID, minAmountCents: minAmountCents.map(Int64.init),
              maxAmountCents: maxAmountCents.map(Int64.init), refundsOnly: refundsOnly ? true : nil, labelId: labelID)
    }
}

extension BulkEditTarget {
    var schema: Components.Schemas.BulkEditTarget {
        switch self {
        case .entries(let refs):
            let expenses = refs.filter { $0.kind == .expense }.map(\.id)
            let income = refs.filter { $0.kind == .income }.map(\.id)
            return .init(expenseIds: expenses.isEmpty ? nil : expenses, incomeIds: income.isEmpty ? nil : income)
        case .filter(let filter):
            return .init(filter: filter.schema)
        }
    }
}

extension BulkEditChanges {
    var schema: Components.Schemas.BulkEditChanges {
        .init(
            date: date.map {
                switch $0 {
                case .exact(let value): .init(mode: .exact, date: value)
                case .dayOfMonth(let day): .init(mode: .dayOfMonth, day: day)
                }
            },
            categoryId: categoryID, sourceId: sourceID, merchant: merchant,
            amountCents: amountCents.map(Int64.init), grossCents: grossCents.map(Int64.init),
            grossTaxableCents: grossTaxableCents.map(Int64.init), netCents: netCents.map(Int64.init), note: note, addLabelIds: addLabelIDs, removeLabelIds: removeLabelIDs
        )
    }
}
