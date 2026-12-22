import Foundation
import OpenAPIRuntime

extension APIClient: ImportsAPI {
    /// A template or problem-rows workbook is small; the upload itself is capped at 10 MB.
    private static let maxWorkbookBytes = 32 * 1024 * 1024

    /// Downloads the import workbook, with the user's categories and sources as dropdowns.
    /// - Returns: The `.xlsx` file.
    /// - Throws: `APIError` when the request fails or the answer isn't a workbook.
    func downloadImportTemplate() async throws(APIError) -> ImportFile {
        try await perform {
            let ok = try await client.downloadImportTemplate().ok
            guard case .applicationVnd_openxmlformatsOfficedocument_spreadsheetml_sheet(let body) = ok.body else {
                throw APIError.unexpected()
            }
            return try await Self.workbook(body, header: ok.headers.contentDisposition, fallback: "penny-pincher-import.xlsx")
        }
    }

    /// Sends a workbook as a multipart form to be checked. Nothing is imported yet.
    /// - Parameters:
    ///   - fileName: The name to show in the review and the history.
    ///   - data: The `.xlsx` file's bytes.
    /// - Returns: The import in `review`, with what the check found.
    /// - Throws: `APIError`, with `invalid_import_file` or `file_too_large` when the file is
    ///   refused.
    func uploadImport(fileName: String, data: Data) async throws(APIError) -> ImportDetail {
        try await perform {
            let part = MultipartPart(
                payload: Operations.UploadImport.Input.Body.MultipartFormPayload.FilePayload(body: HTTPBody(data)),
                filename: fileName
            )
            let form = MultipartBody<Operations.UploadImport.Input.Body.MultipartFormPayload>([.file(part)])
            let created = try await client.uploadImport(body: .multipartForm(form)).created
            return ImportDetail(try created.body.json)
        }
    }

    /// Lists the user's imports (`GET /v1/imports`).
    /// - Parameter status: Only imports in this status, or nil for all.
    /// - Returns: The imports, newest first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listImports(status: ImportStatus?) async throws(APIError) -> [ImportSummary] {
        try await perform {
            let query = Operations.ListImports.Input.Query(status: status.flatMap { .init(rawValue: $0.rawValue) })
            return try await client.listImports(query: query).ok.body.json.items.map(ImportSummary.init)
        }
    }

    /// Reads one import with its check results and progress.
    /// - Parameter id: The import.
    /// - Returns: The import.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func getImport(id: String) async throws(APIError) -> ImportDetail {
        try await perform { ImportDetail(try await client.getImport(path: .init(id: id)).ok.body.json) }
    }

    /// Drops an import that is still in review.
    /// - Parameter id: The import.
    /// - Throws: `APIError`, with `import_wrong_status` once it has started.
    func discardImport(id: String) async throws(APIError) {
        try await perform { _ = try await client.discardImport(path: .init(id: id)).noContent }
    }

    /// Downloads the rows with problems, with a Problem column.
    /// - Parameter id: The import.
    /// - Returns: The `.xlsx` file.
    /// - Throws: `APIError` when the request fails or the answer isn't a workbook.
    func downloadImportProblems(id: String) async throws(APIError) -> ImportFile {
        try await perform {
            let ok = try await client.downloadImportProblems(path: .init(id: id)).ok
            guard case .applicationVnd_openxmlformatsOfficedocument_spreadsheetml_sheet(let body) = ok.body else {
                throw APIError.unexpected()
            }
            return try await Self.workbook(body, header: ok.headers.contentDisposition, fallback: "penny-pincher-import-problems.xlsx")
        }
    }

    /// Starts importing the ready rows; the server answers at once and carries on in the
    /// background.
    /// - Parameter id: The import, in `review`.
    /// - Returns: The import, now running.
    /// - Throws: `APIError`, with `import_in_progress` or `import_wrong_status` when it can't
    ///   start.
    func startImport(id: String) async throws(APIError) -> ImportDetail {
        try await perform { ImportDetail(try await client.startImport(path: .init(id: id)).accepted.body.json) }
    }

    /// Stops a running import and removes every entry it added.
    /// - Parameter id: The import.
    /// - Returns: The cancelled import.
    /// - Throws: `APIError`, with `import_wrong_status` when it isn't running.
    func cancelImport(id: String) async throws(APIError) -> ImportDetail {
        try await perform { ImportDetail(try await client.cancelImport(path: .init(id: id)).ok.body.json) }
    }

    /// Undoes a finished import, deleting every entry it added, edited ones included.
    /// - Parameter id: The import.
    /// - Returns: The undone import.
    /// - Throws: `APIError`, with `import_wrong_status` when it isn't completed.
    func undoImport(id: String) async throws(APIError) -> ImportDetail {
        try await perform { ImportDetail(try await client.undoImport(path: .init(id: id)).ok.body.json) }
    }

    // MARK: Review

    /// Reads one page of an import's checked rows, in file order.
    /// - Parameters:
    ///   - id: The import, in `review`.
    ///   - filter: Which rows to list.
    ///   - page: The page number, from 1.
    ///   - pageSize: How many rows a page holds.
    /// - Returns: The page and the total number of matching rows.
    /// - Throws: `APIError`, with `import_wrong_status` once the review is over.
    func listImportRows(id: String, filter: ImportRowFilter, page: Int, pageSize: Int) async throws(APIError) -> ImportRowPage {
        try await perform {
            let query = Operations.ListImportRows.Input.Query(
                sheet: filter.sheet.flatMap { .init(rawValue: $0.rawValue) },
                year: filter.year,
                month: filter.month,
                status: filter.status.flatMap { .init(rawValue: $0.rawValue) },
                q: filter.query.isEmpty ? nil : filter.query,
                page: page,
                pageSize: pageSize
            )
            let body = try await client.listImportRows(path: .init(id: id), query: query).ok.body.json
            return ImportRowPage(items: body.items.map(ImportReviewRow.init), page: body.page, pageSize: body.pageSize,
                                 total: body.total)
        }
    }

    /// Changes fields of some rows; the server checks them again.
    /// - Parameters:
    ///   - id: The import, in `review`.
    ///   - target: The rows, listed or by filter.
    ///   - changes: The fields to set; nil ones stay.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func editImportRows(id: String, target: ImportRowTarget, changes: ImportRowChanges) async throws(APIError) -> ImportEditResult {
        try await perform {
            let body = Operations.EditImportRows.Input.Body.JsonPayload(target: target.schema, changes: changes.schema)
            return ImportEditResult(try await client.editImportRows(path: .init(id: id), body: .json(body)).ok.body.json)
        }
    }

    /// Leaves rows out of the import.
    /// - Parameters:
    ///   - id: The import, in `review`.
    ///   - target: The rows, listed or by filter.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func skipImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try await perform {
            let body = Operations.SkipImportRows.Input.Body.JsonPayload(target: target.schema)
            return ImportEditResult(try await client.skipImportRows(path: .init(id: id), body: .json(body)).ok.body.json)
        }
    }

    /// Brings skipped rows back into the import.
    /// - Parameters:
    ///   - id: The import, in `review`.
    ///   - target: The rows, listed or by filter.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func restoreImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try await perform {
            let body = Operations.RestoreImportRows.Input.Body.JsonPayload(target: target.schema)
            return ImportEditResult(try await client.restoreImportRows(path: .init(id: id), body: .json(body)).ok.body.json)
        }
    }

    /// Puts rows back to the file's values, clearing their edited and skipped marks.
    /// - Parameters:
    ///   - id: The import, in `review`.
    ///   - target: The rows, listed or by filter.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revertImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try await perform {
            let body = Operations.RevertImportRows.Input.Body.JsonPayload(target: target.schema)
            return ImportEditResult(try await client.revertImportRows(path: .init(id: id), body: .json(body)).ok.body.json)
        }
    }

    /// Reads the steps taken in a review.
    /// - Parameter id: The import, in `review`.
    /// - Returns: The history, newest step first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func listImportEdits(id: String) async throws(APIError) -> ImportEditHistory {
        try await perform { ImportEditHistory(try await client.listImportEdits(path: .init(id: id)).ok.body.json) }
    }

    /// Takes back the review's latest step.
    /// - Parameter id: The import, in `review`.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError`, with `invalid_request` when there is nothing to undo.
    func undoImportEdit(id: String) async throws(APIError) -> ImportEditResult {
        try await perform { ImportEditResult(try await client.undoImportEdit(path: .init(id: id)).ok.body.json) }
    }

    /// Repeats the step undone last.
    /// - Parameter id: The import, in `review`.
    /// - Returns: What changed, with the import's new counts and history.
    /// - Throws: `APIError`, with `invalid_request` when there is nothing to redo.
    func redoImportEdit(id: String) async throws(APIError) -> ImportEditResult {
        try await perform { ImportEditResult(try await client.redoImportEdit(path: .init(id: id)).ok.body.json) }
    }

    /// Collects a downloaded workbook into memory.
    /// - Parameters:
    ///   - body: The response body, at most 32 MB.
    ///   - header: The `Content-Disposition` header, for the file name.
    ///   - fallback: The name to use when the header has none.
    /// - Returns: The file.
    /// - Throws: An error when the body is too large or the connection drops.
    private static func workbook(_ body: HTTPBody, header: String?, fallback: String) async throws -> ImportFile {
        let data = try await Data(collecting: body, upTo: maxWorkbookBytes)
        return ImportFile(data: data, fileName: fileName(from: header) ?? fallback)
    }
}

// MARK: Mapping

extension ImportSummary {
    /// Maps an import's history row. An unknown status reads as failed.
    /// - Parameter schema: The API's import summary.
    init(_ schema: Components.Schemas.ImportSummary) {
        self.init(id: schema.id, fileName: schema.fileName, status: ImportStatus(rawValue: schema.status.rawValue) ?? .failed,
                  createdAt: schema.createdAt, finishedAt: schema.finishedAt, firstMonth: schema.firstMonth,
                  lastMonth: schema.lastMonth, rowsReady: schema.rowsReady, rowsWithProblems: schema.rowsWithProblems,
                  entriesImported: schema.entriesImported, rowsSkipped: schema.rowsSkipped)
    }
}

extension ImportProgress {
    /// Maps an import's progress. An unknown status reads as running.
    /// - Parameter schema: The API's progress, also sent as `progress` events.
    init(_ schema: Components.Schemas.ImportProgress) {
        self.init(status: ImportStatus(rawValue: schema.status.rawValue) ?? .running, rowsDone: schema.rowsDone,
                  rowsTotal: schema.rowsTotal, currentMonth: schema.currentMonth, etaSeconds: schema.etaSeconds,
                  years: schema.years.map { Year(year: $0.year, rowsDone: $0.rowsDone, rowsTotal: $0.rowsTotal) })
    }
}

extension ImportDetail {
    /// Maps an import with its check results.
    /// - Parameter schema: The API's import: the summary in `value1`, the rest in `value2`.
    init(_ schema: Components.Schemas.Import) {
        let extra = schema.value2
        self.init(
            summary: ImportSummary(schema.value1),
            expenseRows: extra.expenseRows,
            incomeRows: extra.incomeRows,
            years: extra.years.map {
                ImportYear(year: $0.year, months: $0.months, expenseRows: $0.expenseRows, incomeRows: $0.incomeRows,
                           spentCents: Int($0.spentCents.value1), rowsWithProblems: $0.rowsWithProblems)
            },
            monthsWithExistingEntries: extra.monthsWithExistingEntries.map {
                ExistingMonth(month: $0.month, existingEntries: $0.existingEntries, fileEntries: $0.fileEntries)
            },
            issues: extra.issues.map {
                ImportIssue(sheet: ImportIssue.Sheet(rawValue: $0.sheet.rawValue) ?? .expenses, row: $0.row,
                            column: $0.column, code: $0.code.rawValue, value: $0.value, message: $0.message)
            },
            issuesTruncated: extra.issuesTruncated,
            progress: extra.progress.map { ImportProgress($0.value1) },
            failureReason: extra.failureReason
        )
    }
}

extension ImportReviewRow {
    /// Maps a checked row. Values the app doesn't know read as the Expenses sheet, a problem row or
    /// a new merchant.
    /// - Parameter schema: The API's review row.
    init(_ schema: Components.Schemas.ImportReviewRow) {
        self.init(
            sheet: ImportSheet(rawValue: schema.sheet.rawValue) ?? .expenses,
            rowNumber: schema.rowNumber,
            status: ImportRowStatus(rawValue: schema.status.rawValue) ?? .problem,
            edited: schema.edited,
            date: schema.date,
            category: schema.category,
            merchant: schema.merchant,
            source: schema.source,
            amountCents: schema.amountCents.map(Int.init),
            grossCents: schema.grossCents.map(Int.init),
            grossTaxableCents: schema.grossTaxableCents.map(Int.init),
            netCents: schema.netCents.map(Int.init),
            note: schema.note,
            issues: schema.issues.map {
                ImportIssue(sheet: ImportIssue.Sheet(rawValue: $0.sheet.rawValue) ?? .expenses, row: $0.row,
                            column: $0.column, code: $0.code.rawValue, value: $0.value, message: $0.message)
            },
            merchantMatch: ImportMerchantMatch(kind: ImportMerchantMatch.Kind(rawValue: schema.merchantMatch.kind.rawValue) ?? .new,
                                               similar: schema.merchantMatch.similar),
            possibleDuplicate: schema.possibleDuplicate
        )
    }
}

extension ImportEditHistory {
    /// Maps the review's edit history. An unknown action reads as an edit.
    /// - Parameter schema: The API's history.
    init(_ schema: Components.Schemas.ImportEditHistory) {
        self.init(
            items: schema.items.map {
                ImportEditStep(id: $0.id, action: ImportEditStep.Action(rawValue: $0.action.rawValue) ?? .edit, fields: $0.fields,
                               rowsChanged: $0.rowsChanged, createdAt: $0.createdAt, undone: $0.undone)
            },
            canUndo: schema.canUndo, canRedo: schema.canRedo, trimmed: schema.trimmed
        )
    }
}

extension ImportEditResult {
    /// Maps what a review action did.
    /// - Parameter schema: The API's result.
    init(_ schema: Components.Schemas.ImportEditResult) {
        self.init(matched: schema.matched, changed: schema.changed, unchanged: schema.unchanged,
                  stillWithProblems: schema.stillWithProblems, history: ImportEditHistory(schema.history),
                  summary: ImportSummary(schema._import.value1))
    }
}

extension ImportRowFilter {
    var schema: Components.Schemas.ImportRowFilter {
        .init(sheet: sheet.flatMap { .init(rawValue: $0.rawValue) }, year: year, month: month,
              status: status.flatMap { .init(rawValue: $0.rawValue) }, q: query.isEmpty ? nil : query)
    }
}

extension ImportRowTarget {
    var schema: Components.Schemas.ImportRowTarget {
        switch self {
        case .rows(let refs):
            .init(rows: refs.map { .init(sheet: .init(rawValue: $0.sheet.rawValue) ?? .expenses, rowNumber: $0.rowNumber) })
        case .filter(let filter):
            .init(filter: filter.schema)
        }
    }
}

extension ImportRowChanges {
    var schema: Components.Schemas.ImportRowChanges {
        .init(
            date: date.map {
                switch $0 {
                case .exact(let value): .init(mode: .exact, date: value)
                case .dayOfMonth(let day): .init(mode: .dayOfMonth, day: day)
                }
            },
            category: category, source: source, merchant: merchant,
            amountCents: amountCents.map(Int64.init), grossCents: grossCents.map(Int64.init),
            grossTaxableCents: grossTaxableCents.map(Int64.init), netCents: netCents.map(Int64.init), note: note
        )
    }
}
