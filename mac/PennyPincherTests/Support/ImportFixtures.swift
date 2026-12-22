import Foundation
@testable import PennyPincher

enum ImportFixtures {
    /// An import with 10 ready rows and 3 with problems.
    /// - Parameters:
    ///   - status: Its status.
    ///   - entries: How many entries it has added.
    /// - Returns: The summary.
    static func summary(_ status: ImportStatus = .review, entries: Int = 0) -> ImportSummary {
        ImportSummary(id: "i1", fileName: "history.xlsx", status: status, createdAt: Date(timeIntervalSince1970: 0),
                      finishedAt: nil, firstMonth: "2023-01", lastMonth: "2024-06", rowsReady: 10, rowsWithProblems: 3,
                      entriesImported: entries)
    }

    static var review: ImportDetail {
        ImportDetail(
            summary: summary(),
            expenseRows: 11, incomeRows: 2,
            years: [ImportYear(year: 2023, months: 12, expenseRows: 6, incomeRows: 1, spentCents: 12_345, rowsWithProblems: 2)],
            monthsWithExistingEntries: [.init(month: "2024-03", existingEntries: 4, fileEntries: 2)],
            issues: (1...7).map {
                ImportIssue(sheet: .expenses, row: $0 + 1, column: "Category", code: "unknown_category", value: "x", message: "m")
            } + [ImportIssue(sheet: .income, row: 5, column: "Date", code: "invalid_date", value: "?", message: "bad date")],
            issuesTruncated: false, progress: nil, failureReason: nil)
    }

    /// A running import's progress out of 10 rows.
    /// - Parameter done: Rows done.
    /// - Returns: The progress.
    static func progress(done: Int = 5) -> ImportProgress {
        ImportProgress(status: .running, rowsDone: done, rowsTotal: 10, currentMonth: "2023-03", etaSeconds: 90,
                       years: [.init(year: 2023, rowsDone: done, rowsTotal: 10)])
    }

    /// The `review` import in another status.
    /// - Parameters:
    ///   - status: Its status.
    ///   - entries: How many entries it has added.
    /// - Returns: The import.
    static func detail(_ status: ImportStatus, entries: Int = 0) -> ImportDetail {
        var detail = review
        detail.summary = summary(status, entries: entries)
        return detail
    }
}

/// A scripted event source: each call to `events` plays the next script.
final class ScriptedEvents: ImportEventSource, @unchecked Sendable {
    enum Step: Sendable { case event(ImportEvent), drop }

    private let lock = NSLock()
    private var scripts: [[Step]]
    private(set) var connections = 0

    /// Creates the source.
    /// - Parameter scripts: One script per connection, in order; later connections end at once.
    init(_ scripts: [[Step]]) { self.scripts = scripts }

    /// Counts the connection and plays the next script.
    /// - Parameter importID: Ignored.
    /// - Returns: The script's events. It ends normally after them, or with a network `APIError` at
    ///   a `drop`.
    func events(importID: String) -> AsyncThrowingStream<ImportEvent, any Error> {
        let script: [Step] = lock.withLock {
            connections += 1
            return scripts.isEmpty ? [] : scripts.removeFirst()
        }
        return AsyncThrowingStream { continuation in
            for step in script {
                switch step {
                case .event(let event): continuation.yield(event)
                case .drop: continuation.finish(throwing: APIError.network())
                }
            }
            continuation.finish()
        }
    }
}

extension ImportFixtures {
    /// `count` expense rows (every fourth has a problem) and `income` income rows, in file order.
    /// - Parameters:
    ///   - count: How many expense rows.
    ///   - income: How many income rows.
    ///   - merchantMatch: How every expense row's merchant matches the stored ones.
    /// - Returns: The rows.
    static func rows(expenses count: Int = 6, income: Int = 2, merchantMatch: ImportMerchantMatch = .new) -> [ImportReviewRow] {
        let expenses = (0..<count).map { index in
            let problem = index % 4 == 3
            return ImportReviewRow(
                sheet: .expenses, rowNumber: index + 2, status: problem ? .problem : .ready, edited: false,
                date: "2023-0\(index % 3 + 1)-1\(index % 9)", category: problem ? "Pets" : "Food", merchant: "Shop \(index % 2)",
                source: nil, amountCents: 1_000 + index, grossCents: nil, grossTaxableCents: nil, netCents: nil, note: nil,
                issues: problem ? [ImportIssue(sheet: .expenses, row: index + 2, column: "Category", code: "unknown_category",
                                               value: "Pets", message: "Unknown category")] : [],
                merchantMatch: merchantMatch, possibleDuplicate: false)
        }
        let incomes = (0..<income).map { index in
            ImportReviewRow(
                sheet: .income, rowNumber: index + 2, status: .ready, edited: false, date: "2023-0\(index + 1)-25",
                category: nil, merchant: nil, source: "Salary", amountCents: nil, grossCents: 5_000, grossTaxableCents: 4_800,
                netCents: 4_000, note: nil, issues: [], merchantMatch: .new, possibleDuplicate: false)
        }
        return expenses + incomes
    }
}
