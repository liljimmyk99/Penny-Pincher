/// Search and bulk edit (§6.16): the search, a preview or apply of an edit, and its undo and redo.
protocol SearchAPI: Sendable {
    /// One page of saved entries that match.
    /// - Parameters:
    ///   - filter: The text and filters; an empty one matches everything.
    ///   - sort: The column and direction; the order holds across pages.
    ///   - cursor: The last page's `nextCursor`, or nil for the first page.
    ///   - limit: How many entries a page holds.
    /// - Returns: The page, with counts per kind over every page and the matching merchants.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func searchEntries(_ filter: SearchFilter, sort: SearchSort, cursor: String?, limit: Int) async throws(APIError) -> SearchPage
    /// The latest 50 bulk edits and deletes.
    /// - Returns: The history, newest first, with what can be undone and redone.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listBulkEdits() async throws(APIError) -> BulkEditHistory
    /// With `dryRun` nothing is written and entries that would fail come back as problems.
    /// - Parameters:
    ///   - target: The entries, or a filter for everything it matches (at most 20,000).
    ///   - changes: The fields to set; nil ones stay. Both kinds together accept only date and
    ///     note.
    ///   - dryRun: True only previews.
    /// - Returns: Each entry before and after, the merchants it creates, the problems and, once
    ///   applied, the batch.
    /// - Throws: `APIError` when a change doesn't fit the entries or the server can't be reached.
    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult
    /// Deletes the target's entries as one undoable batch; with `dryRun` only says what would go.
    /// - Parameters:
    ///   - target: The entries, or a filter for everything it matches (at most 20,000).
    ///   - dryRun: True only counts.
    /// - Returns: The counts and totals in `deletion` and, once applied, the batch.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult
    /// Takes back a bulk edit or delete. Entries deleted since an edit are skipped.
    /// - Parameter id: The newest batch that is not undone.
    /// - Returns: How many entries were put back and skipped, and the new history.
    /// - Throws: `APIError`, with `not_latest_batch` when a newer batch comes first.
    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult
    /// Repeats the batch undone last.
    /// - Parameter id: That batch.
    /// - Returns: How many entries were changed again and skipped, and the new history.
    /// - Throws: `APIError`, with `nothing_to_redo` when it can't be repeated.
    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult
}
