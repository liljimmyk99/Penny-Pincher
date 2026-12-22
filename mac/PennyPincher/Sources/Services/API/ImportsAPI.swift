import Foundation

/// The Excel import (§6.14): template, upload and check, start, cancel, undo and history.
protocol ImportsAPI: Sendable {
    /// The workbook to fill in, with dropdowns of the user's categories and sources.
    /// - Returns: The `.xlsx` file and its name.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func downloadImportTemplate() async throws(APIError) -> ImportFile
    /// Uploads a workbook and checks every row. Nothing is imported until `startImport`.
    /// - Parameters:
    ///   - fileName: The file's name, shown in the review and the history.
    ///   - data: The `.xlsx` bytes, at most 10 MB.
    /// - Returns: The import in `review`, with the rows and problems found. It expires after 24
    ///   hours.
    /// - Throws: `APIError`, with `invalid_import_file` or `file_too_large` when the file is
    ///   refused.
    func uploadImport(fileName: String, data: Data) async throws(APIError) -> ImportDetail
    /// The user's imports, newest first.
    /// - Parameter status: Only imports in this status, or nil for all.
    /// - Returns: The imports, without check results.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listImports(status: ImportStatus?) async throws(APIError) -> [ImportSummary]
    /// One import with its check results and, while it runs, its progress.
    /// - Parameter id: The import.
    /// - Returns: The import.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func getImport(id: String) async throws(APIError) -> ImportDetail
    /// Only for an import still in review.
    /// - Parameter id: The import.
    /// - Throws: `APIError`, with `import_wrong_status` once it has started.
    func discardImport(id: String) async throws(APIError)
    /// The rows with problems, in the template's layout plus a Problem column.
    /// - Parameter id: The import, in any status.
    /// - Returns: The `.xlsx` file and its name.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func downloadImportProblems(id: String) async throws(APIError) -> ImportFile
    /// Starts importing the ready rows in the background. Rows with problems and skipped rows are
    /// left out.
    /// - Parameter id: The import, in `review`.
    /// - Returns: The import, now `running`.
    /// - Throws: `APIError`, with `import_in_progress` when another one is running or
    ///   `import_wrong_status` when it isn't in review.
    func startImport(id: String) async throws(APIError) -> ImportDetail
    /// Removes everything the import added.
    /// Returns once that is done.
    /// - Parameter id: The running import.
    /// - Returns: The import, now `cancelled`.
    /// - Throws: `APIError`, with `import_wrong_status` when it isn't running.
    func cancelImport(id: String) async throws(APIError) -> ImportDetail
    /// Deletes every entry a finished import added, edited ones included. Entries added by hand
    /// stay.
    /// - Parameter id: The completed import.
    /// - Returns: The import, now `undone`.
    /// - Throws: `APIError`, with `import_wrong_status` when it isn't completed.
    func undoImport(id: String) async throws(APIError) -> ImportDetail

    // MARK: Review (only while the import is in `review`)

    /// One page of the checked rows, in file order.
    /// - Parameters:
    ///   - id: The import.
    ///   - filter: Which rows to list.
    ///   - page: The page number, from 1.
    ///   - pageSize: How many rows a page holds.
    /// - Returns: The page and the total number of matching rows.
    /// - Throws: `APIError`, with `import_wrong_status` once the review is over.
    func listImportRows(id: String, filter: ImportRowFilter, page: Int, pageSize: Int) async throws(APIError) -> ImportRowPage
    /// Changes fields of the target rows and checks them again. One history step.
    /// - Parameters:
    ///   - id: The import.
    ///   - target: Up to 1,000 rows of one sheet, or a filter with a sheet.
    ///   - changes: The fields to set; nil ones stay. Categories and sources must exist.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError` when a change doesn't fit the sheet, the review is over, or the server
    ///   can't be reached.
    func editImportRows(id: String, target: ImportRowTarget, changes: ImportRowChanges) async throws(APIError) -> ImportEditResult
    /// Leaves the target rows out of the import. One history step.
    /// - Parameters:
    ///   - id: The import.
    ///   - target: The rows, on either sheet or both.
    /// - Returns: What changed; rows already skipped count as unchanged.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func skipImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    /// Brings skipped rows back. One history step.
    /// - Parameters:
    ///   - id: The import.
    ///   - target: The rows, on either sheet or both.
    /// - Returns: What changed; rows that weren't skipped count as unchanged.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func restoreImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    /// Puts rows back to the file's values, checks them again, and clears their edited and skipped
    /// marks. One history step.
    /// - Parameters:
    ///   - id: The import.
    ///   - target: The rows, on either sheet or both.
    /// - Returns: What changed; rows already as uploaded count as unchanged.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revertImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    /// The steps taken in this review.
    /// - Parameter id: The import.
    /// - Returns: The history, newest first; `trimmed` says the oldest steps were dropped.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listImportEdits(id: String) async throws(APIError) -> ImportEditHistory
    /// Takes back the latest step.
    /// - Parameter id: The import.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError`, with `invalid_request` when there is nothing to undo.
    func undoImportEdit(id: String) async throws(APIError) -> ImportEditResult
    /// Repeats the step undone last. A new step clears it.
    /// - Parameter id: The import.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError`, with `invalid_request` when there is nothing to redo.
    func redoImportEdit(id: String) async throws(APIError) -> ImportEditResult
}
