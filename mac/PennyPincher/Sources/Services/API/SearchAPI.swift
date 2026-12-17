/// Search and bulk edit (§6.16): the search, a preview or apply of an edit, and its undo and redo.
protocol SearchAPI: Sendable {
    func searchEntries(_ filter: SearchFilter, sort: SearchSort, cursor: String?, limit: Int) async throws(APIError) -> SearchPage
    func listBulkEdits() async throws(APIError) -> BulkEditHistory
    /// With `dryRun` nothing is written and entries that would fail come back as problems.
    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult
    /// Deletes the target's entries as one undoable batch; with `dryRun` only says what would go.
    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult
    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult
    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult
}
