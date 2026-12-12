import Foundation

/// The Excel import (§6.14): template, upload and check, start, cancel, undo and history.
protocol ImportsAPI: Sendable {
    func downloadImportTemplate() async throws(APIError) -> ImportFile
    func uploadImport(fileName: String, data: Data) async throws(APIError) -> ImportDetail
    func listImports(status: ImportStatus?) async throws(APIError) -> [ImportSummary]
    func getImport(id: String) async throws(APIError) -> ImportDetail
    /// Only for an import still in review.
    func discardImport(id: String) async throws(APIError)
    func downloadImportProblems(id: String) async throws(APIError) -> ImportFile
    func startImport(id: String) async throws(APIError) -> ImportDetail
    /// Removes everything the import added.
    func cancelImport(id: String) async throws(APIError) -> ImportDetail
    func undoImport(id: String) async throws(APIError) -> ImportDetail

    // MARK: Review (only while the import is in `review`)

    func listImportRows(id: String, filter: ImportRowFilter, page: Int, pageSize: Int) async throws(APIError) -> ImportRowPage
    func editImportRows(id: String, target: ImportRowTarget, changes: ImportRowChanges) async throws(APIError) -> ImportEditResult
    func skipImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    func restoreImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    func revertImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult
    func listImportEdits(id: String) async throws(APIError) -> ImportEditHistory
    func undoImportEdit(id: String) async throws(APIError) -> ImportEditResult
    func redoImportEdit(id: String) async throws(APIError) -> ImportEditResult
}
