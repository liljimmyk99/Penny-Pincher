#if DEBUG
import Foundation

extension PreviewLedgerAPI {
    func searchEntries(_ filter: SearchFilter, sort: SearchSort, cursor: String?, limit: Int) async throws(APIError) -> SearchPage {
        if failing { throw failure }
        return PreviewSearch.page
    }

    func listBulkEdits() async throws(APIError) -> BulkEditHistory {
        if failing { throw failure }
        return PreviewSearch.history
    }

    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        if failing { throw failure }
        return BulkEditResult(dryRun: dryRun, matched: 2, changed: 2, unchanged: 0, createdMerchants: [], items: [], problems: [],
                              batch: nil, history: PreviewSearch.history)
    }

    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        if failing { throw failure }
        return BulkEditResult(dryRun: dryRun, matched: 2, changed: 2, unchanged: 0, createdMerchants: [], items: [], problems: [],
                              batch: nil, history: PreviewSearch.history,
                              deletion: BulkDeletion(expenseCount: 2, expenseCents: 6_050))
    }

    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        if failing { throw failure }
        return BulkEditUndoResult(restored: 2, skipped: 0, history: PreviewSearch.history)
    }

    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        if failing { throw failure }
        return BulkEditUndoResult(restored: 2, skipped: 0, history: PreviewSearch.history)
    }
}

/// Generic made-up search data for previews.
enum PreviewSearch {
    static let page = SearchPage(
        items: [
            SearchEntry(kind: .expense, entryID: "e1", date: "2026-03-04", note: "Weekly shop", confirmed: true, categoryID: "c1",
                        merchant: "Corner Market", amountCents: 4_250),
            SearchEntry(kind: .expense, entryID: "e2", date: "2026-03-02", note: "Returned item", confirmed: false, categoryID: "c1",
                        merchant: "Corner Market", amountCents: -1_800),
            SearchEntry(kind: .income, entryID: "i1", date: "2026-03-01", note: "March pay", confirmed: true,
                        incomeSourceID: "s1", incomeSourceName: "Main job", grossCents: 500_000, grossTaxableCents: 480_000,
                        netCents: 380_000)
        ],
        nextCursor: nil,
        counts: SearchCounts(expenses: 2, income: 1, total: 3),
        merchants: [SearchMerchant(id: "m1", name: "Corner Market", entries: 2, totalCents: 2_450)]
    )

    static let history = BulkEditHistory(
        items: [BulkEditBatch(id: "b1", createdAt: .now, fields: ["category"], entriesChanged: 2, undone: false)],
        canUndo: true, canRedo: false
    )
}
#endif
