import Foundation
import OpenAPIRuntime

extension APIClient: SearchAPI {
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
                sort: .init(rawValue: sort.key.rawValue),
                order: sort.order == .forward ? .asc : .desc,
                limit: limit,
                cursor: cursor
            )
            return SearchPage(try await client.searchEntries(query: query).ok.body.json)
        }
    }

    func listBulkEdits() async throws(APIError) -> BulkEditHistory {
        try await perform { BulkEditHistory(try await client.listBulkEdits().ok.body.json) }
    }

    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try await perform {
            let body = Components.Schemas.BulkEditRequest(target: target.schema, changes: changes.schema, dryRun: dryRun)
            return BulkEditResult(try await client.applyBulkEdit(body: .json(body)).ok.body.json)
        }
    }

    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try await perform {
            let body = Components.Schemas.BulkEditRequest(target: target.schema, delete: true, dryRun: dryRun)
            return BulkEditResult(try await client.applyBulkEdit(body: .json(body)).ok.body.json)
        }
    }

    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try await perform { BulkEditUndoResult(try await client.undoBulkEdit(path: .init(id: id)).ok.body.json) }
    }

    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try await perform { BulkEditUndoResult(try await client.redoBulkEdit(path: .init(id: id)).ok.body.json) }
    }
}

// MARK: Mapping

extension SearchEntry {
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
    init(_ schema: Components.Schemas.BulkEditBatch) {
        self.init(id: schema.id, createdAt: schema.createdAt, fields: schema.fields,
                  entriesChanged: schema.entriesChanged, undone: schema.undone, isDelete: schema.action == .delete)
    }
}

extension BulkEditHistory {
    init(_ schema: Components.Schemas.BulkEditHistory) {
        self.init(items: schema.items.map(BulkEditBatch.init), canUndo: schema.canUndo, canRedo: schema.canRedo)
    }
}

extension BulkEditValues {
    init(_ schema: Components.Schemas.BulkEditEntryValues) {
        self.init(date: schema.date, note: schema.note ?? "", confirmed: schema.confirmed, categoryID: schema.categoryId,
                  merchant: schema.merchant, amountCents: schema.amountCents.map { Int($0) },
                  incomeSourceID: schema.incomeSourceId, grossCents: schema.grossCents.map { Int($0) },
                  grossTaxableCents: schema.grossTaxableCents.map { Int($0) }, netCents: schema.netCents.map { Int($0) })
    }
}

extension BulkEditResult {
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
    init(_ schema: Components.Schemas.BulkDeletion) {
        self.init(expenseCount: schema.expenseCount, expenseCents: Int(schema.expenseCents), refundCount: schema.refundCount,
                  refundCents: Int(schema.refundCents), incomeCount: schema.incomeCount, grossCents: Int(schema.grossCents),
                  grossTaxableCents: Int(schema.grossTaxableCents), netCents: Int(schema.netCents),
                  unlinkedRefunds: schema.unlinkedRefunds)
    }
}

extension BulkEditUndoResult {
    init(_ schema: Components.Schemas.BulkEditUndoResult) {
        self.init(restored: schema.restored, skipped: schema.skipped, history: BulkEditHistory(schema.history))
    }
}

extension SearchFilter {
    var schema: Components.Schemas.SearchFilter {
        .init(q: query.isEmpty ? nil : query, _type: kind.flatMap { .init(rawValue: $0.rawValue) }, year: year, month: month,
              categoryId: categoryID, sourceId: sourceID, minAmountCents: minAmountCents.map(Int64.init),
              maxAmountCents: maxAmountCents.map(Int64.init), refundsOnly: refundsOnly ? true : nil)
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
            grossTaxableCents: grossTaxableCents.map(Int64.init), netCents: netCents.map(Int64.init), note: note
        )
    }
}
