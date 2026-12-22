import Foundation
@testable import PennyPincher

/// An in-memory `LedgerAPI` for view-model tests: scripted data, scripted
/// failures by call name, and a log of every call.
final class FakeLedgerAPI: LedgerAPI, @unchecked Sendable {
    private let lock = NSLock()
    private var state = State()

    struct State {
        var categories: [ExpenseCategory] = []
        var categoryStats: [CategoryStats] = []
        var sources: [IncomeSource] = []
        var sourceStats: [IncomeSourceStats] = []
        var merchants: [Merchant] = []
        var expenses: [Expense] = []
        var income: [IncomeEntry] = []
        var failures: [String: APIError] = [:]
        /// Runs while `expense(id:)` is in flight, to change something mid-load.
        var duringExpense: (@MainActor @Sendable () async -> Void)?
        var calls: [String] = []
        var createdDrafts: [[ExpenseDraft]] = []
        var expenseChanges: [(String, ExpenseChanges)] = []
        var incomeChanges: [(String, IncomeEntryChanges)] = []
        var incomeDrafts: [IncomeEntryDraft] = []
        var queries: [ExpenseQuery] = []
        var reorders: [[String]] = []
        var templates: [Template] = []
        var applies: [TemplateApply] = []
        var applyRequests: [(month: String, templateID: String, mode: ApplyMode)] = []
        /// What a `replaceMonth` apply deleted, by apply id.
        var snapshots: [String: (expenses: [Expense], income: [IncomeEntry])] = [:]
        var templateDrafts: [TemplateExpenseItemDraft] = []
        var templateIncomeDrafts: [TemplateIncomeItemDraft] = []
        var monthly: [String: MonthlySummary] = [:]
        var yearly: [Int: YearlySummary] = [:]
        var savedTrends: [SavedTrend] = []
        var trendDrafts: [SavedTrendDraft] = []
        var trendUpdates: [(id: String, draft: SavedTrendDraft)] = []
        var trendQueries: [CustomTrendQuery] = []
        /// Buckets by the trend's filter (merchant, category or note text).
        var trendBuckets: [String: [TrendBucket]] = [:]
        /// Split-by-category series by the trend's filter, answered only to `splitByCategory` queries.
        var trendSeries: [String: [CustomTrend.Series]] = [:]
        /// The latest matching expense by the trend's filter.
        var trendLastDates: [String: String] = [:]
        var categoryTrends: [Int: CategoryTrends] = [:]
        var exportFile = ExportFile(data: Data([0x50, 0x4B]), fileName: "export.xlsx")
        var exportFormats: [ExportFormat] = []
        var importDetail = ImportFixtures.review
        var importHistory: [ImportSummary] = []
        /// The review list: the rows, the requests that changed them, and the undo/redo snapshots.
        var importRows: [ImportReviewRow] = []
        var rowRequests: [String] = []
        var rowPageSizes: [Int] = []
        var editRequests: [(target: ImportRowTarget, changes: ImportRowChanges)] = []
        var undoStack: [[ImportReviewRow]] = []
        var redoStack: [[ImportReviewRow]] = []
        var importFile = ExportFile(data: Data([0x50, 0x4B]), fileName: "template.xlsx")
        var uploadedFiles: [(name: String, size: Int)] = []
        var account = Account.member
        var accountChanges: [AccountChanges] = []
        var sessions: [UserSession] = []
        var preferences = Preferences.defaults
        var preferenceUpdates: [PreferencesUpdate] = []
        var recolors: [(id: String, color: String?)] = []
        /// Settings › Merchants: the list with counts, the searches sent and the merges.
        var merchantSummaries: [MerchantSummary] = []
        var merchantSearches: [String] = []
        var merchantSuggestions: [MerchantSuggestion] = []
        var dismissals: [[String]] = []
        var merges: [(ids: [String], name: String)] = []
        var defaultTemplateID: String?
        /// Deleted templates waiting for Undo.
        var deletedTemplates: [Template] = []
        var deletedCategories: [ExpenseCategory] = []
        var deleteAllConfirms: [String] = []
        /// Search and bulk edit: the stored entries, the requests, the scripted preview and the history.
        var searchEntries: [SearchEntry] = []
        var similarMerchants: [String] = []
        var searchMerchants: [SearchMerchant] = []
        var searchRequests: [(filter: SearchFilter, cursor: String?, limit: Int)] = []
        var searchSorts: [SearchSort] = []
        var bulkRequests: [(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool)] = []
        var deleteRequests: [(target: BulkEditTarget, dryRun: Bool)] = []
        var bulkPreview: BulkEditResult?
        var bulkHistory = BulkEditHistory.empty
        var bulkUndone: [String] = []
        var bulkRedone: [String] = []
        var labels: [SpendingLabel] = []
    }

    /// Reads or changes the fake's data under its lock.
    /// - Parameter body: Gets the data; don't call the fake again inside it.
    /// - Returns: What `body` returns.
    func with<T>(_ body: (inout State) -> T) -> T { lock.withLock { body(&state) } }

    var calls: [String] { with { $0.calls } }

    /// Logs a call, then fails it if a test asked for that.
    /// - Parameter call: The call's name, with its main arguments after colons, such as
    ///   `template:t1`.
    /// - Throws: The error `failures` holds for this call.
    private func record(_ call: String) throws(APIError) {
        let failure: APIError? = with {
            $0.calls.append(call)
            return $0.failures[call]
        }
        if let failure { throw failure }
    }

    // MARK: Labels

    /// Logs the call.
    /// - Returns: The stored labels.
    /// - Throws: The error `failures` holds for this call.
    func labels() async throws(APIError) -> [SpendingLabel] {
        try record("labels")
        return with { $0.labels }
    }

    /// Adds a label.
    /// - Parameter name: Its name.
    /// - Returns: The new label.
    /// - Throws: The error `failures` holds for this call.
    func createLabel(name: String) async throws(APIError) -> SpendingLabel {
        try record("createLabel:\(name)")
        return with { state in
            let label = SpendingLabel(id: "l\(state.labels.count + 1)", name: name, expenseCount: 0)
            state.labels.append(label)
            return label
        }
    }

    /// Renames a stored label.
    /// - Parameters:
    ///   - id: The label; it must exist.
    ///   - name: The new name.
    /// - Returns: The label.
    /// - Throws: The error `failures` holds for this call.
    func renameLabel(id: String, name: String) async throws(APIError) -> SpendingLabel {
        try record("renameLabel:\(id)")
        return with { state in
            let index = state.labels.firstIndex { $0.id == id }!
            state.labels[index].name = name
            return state.labels[index]
        }
    }

    /// Removes a label.
    /// - Parameter id: The label.
    /// - Throws: The error `failures` holds for this call.
    func deleteLabel(id: String) async throws(APIError) {
        try record("deleteLabel:\(id)")
        with { $0.labels.removeAll { $0.id == id } }
    }

    /// Sets a stored expense's labels.
    /// - Parameters:
    ///   - expenseID: The expense; it must exist.
    ///   - labelIDs: Its labels.
    /// - Throws: The error `failures` holds for this call.
    func setExpenseLabels(expenseID: String, labelIDs: [String]) async throws(APIError) {
        try record("setExpenseLabels:\(expenseID)")
        with { state in
            let index = state.expenses.firstIndex { $0.id == expenseID }!
            state.expenses[index].labelIDs = labelIDs
        }
    }

    // MARK: Categories

    /// Logs the call.
    /// - Returns: The stored categories.
    /// - Throws: The error `failures` holds for this call.
    func categories() async throws(APIError) -> [ExpenseCategory] {
        try record("categories")
        return with { $0.categories }
    }

    /// Logs the call.
    /// - Parameter year: Only logged.
    /// - Returns: The scripted figures.
    /// - Throws: The error `failures` holds for this call.
    func categoryStats(year: Int) async throws(APIError) -> [CategoryStats] {
        try record("categoryStats:\(year)")
        return with { $0.categoryStats }
    }

    /// Adds a category before the last one, which is "Other" in the fixtures.
    /// - Parameter name: Its name; the id is `new-` and the name.
    /// - Returns: The new category.
    /// - Throws: The error `failures` holds for this call.
    func createCategory(name: String) async throws(APIError) -> ExpenseCategory {
        try record("createCategory:\(name)")
        return with { state in
            let category = ExpenseCategory(id: "new-\(name)", name: name, color: nil, isSaving: false,
                                           isProtected: false, sortOrder: state.categories.count)
            state.categories.insert(category, at: max(0, state.categories.count - 1))
            return category
        }
    }

    /// Renames a stored category.
    /// - Parameters:
    ///   - id: The category; it must exist.
    ///   - name: The new name.
    /// - Returns: The changed category.
    /// - Throws: The error `failures` holds for this call.
    func renameCategory(id: String, name: String) async throws(APIError) -> ExpenseCategory {
        try record("renameCategory:\(id):\(name)")
        return with { state in
            let index = state.categories.firstIndex { $0.id == id }!
            state.categories[index].name = name
            return state.categories[index]
        }
    }

    /// Recolours a stored category and records it in `recolors`.
    /// - Parameters:
    ///   - id: The category; it must exist.
    ///   - color: `#RRGGBB`, or nil for automatic.
    /// - Returns: The changed category.
    /// - Throws: The error `failures` holds for this call.
    func recolorCategory(id: String, color: String?) async throws(APIError) -> ExpenseCategory {
        try record("recolorCategory:\(id)")
        return with { state in
            state.recolors.append((id, color))
            let index = state.categories.firstIndex { $0.id == id }!
            state.categories[index].color = color
            return state.categories[index]
        }
    }

    /// Removes a category, keeping it for `restoreCategory`. Its entries aren't moved.
    /// - Parameter id: The category.
    /// - Throws: The error `failures` holds for this call.
    func deleteCategory(id: String) async throws(APIError) {
        try record("deleteCategory:\(id)")
        with { state in
            state.deletedCategories += state.categories.filter { $0.id == id }
            state.categories.removeAll { $0.id == id }
        }
    }

    /// Puts a deleted category back at the end.
    /// - Parameter id: The category.
    /// - Returns: The category.
    /// - Throws: `not_found` when it wasn't deleted, or the error `failures` holds for this call.
    func restoreCategory(id: String) async throws(APIError) -> ExpenseCategory {
        try record("restoreCategory:\(id)")
        let restored: ExpenseCategory? = with { state in
            guard let index = state.deletedCategories.firstIndex(where: { $0.id == id }) else { return nil }
            let category = state.deletedCategories.remove(at: index)
            state.categories.append(category)
            return category
        }
        guard let restored else { throw APIError.code("not_found", status: 404) }
        return restored
    }

    /// Reorders the categories and records it in `reorders`.
    /// - Parameter ids: Every id, in the new order.
    /// - Returns: The categories in that order.
    /// - Throws: The error `failures` holds for this call.
    func reorderCategories(ids: [String]) async throws(APIError) -> [ExpenseCategory] {
        try record("reorderCategories")
        return with { state in
            state.reorders.append(ids)
            state.categories = ids.compactMap { id in state.categories.first { $0.id == id } }
            return state.categories
        }
    }

    /// Logs the call.
    /// - Returns: The stored income sources.
    /// - Throws: The error `failures` holds for this call.
    func incomeSources() async throws(APIError) -> [IncomeSource] {
        try record("incomeSources")
        return with { $0.sources }
    }

    /// Logs the call.
    /// - Parameter year: Only logged.
    /// - Returns: The scripted figures.
    /// - Throws: The error `failures` holds for this call.
    func incomeSourceStats(year: Int) async throws(APIError) -> [IncomeSourceStats] {
        try record("incomeSourceStats:\(year)")
        return with { $0.sourceStats }
    }

    /// Makes an income source but doesn't store it.
    /// - Parameter name: Its name; the id is `new-` and the name.
    /// - Returns: The new source.
    /// - Throws: The error `failures` holds for this call.
    func createIncomeSource(name: String) async throws(APIError) -> IncomeSource {
        try record("createIncomeSource:\(name)")
        return IncomeSource(id: "new-\(name)", name: name, isProtected: false, hasEntries: false, sortOrder: 9)
    }

    /// Renames a stored income source.
    /// - Parameters:
    ///   - id: The source; it must exist.
    ///   - name: The new name.
    /// - Returns: The changed source.
    /// - Throws: The error `failures` holds for this call.
    func renameIncomeSource(id: String, name: String) async throws(APIError) -> IncomeSource {
        try record("renameIncomeSource:\(id):\(name)")
        return with { state in
            let index = state.sources.firstIndex { $0.id == id }!
            state.sources[index].name = name
            return state.sources[index]
        }
    }

    /// Removes an income source, even one with entries.
    /// - Parameter id: The source.
    /// - Throws: The error `failures` holds for this call.
    func deleteIncomeSource(id: String) async throws(APIError) {
        try record("deleteIncomeSource:\(id)")
        with { $0.sources.removeAll { $0.id == id } }
    }

    /// Reorders the income sources and records it in `reorders`.
    /// - Parameter ids: Every id, in the new order.
    /// - Returns: The sources in that order.
    /// - Throws: The error `failures` holds for this call.
    func reorderIncomeSources(ids: [String]) async throws(APIError) -> [IncomeSource] {
        try record("reorderIncomeSources")
        return with { state in
            state.reorders.append(ids)
            state.sources = ids.compactMap { id in state.sources.first { $0.id == id } }
            return state.sources
        }
    }

    // MARK: Entries

    /// Finds stored merchants by the start of their name, ignoring case.
    /// - Parameter prefix: The text to match.
    /// - Returns: The matches, in stored order.
    /// - Throws: The error `failures` holds for this call.
    func merchants(prefix: String) async throws(APIError) -> [Merchant] {
        try record("merchants:\(prefix)")
        return with { $0.merchants.filter { $0.name.lowercased().hasPrefix(prefix.lowercased()) } }
    }

    /// Logs the call.
    /// - Returns: Every stored merchant, by name.
    /// - Throws: The error `failures` holds for this call.
    func allMerchants() async throws(APIError) -> [Merchant] {
        try record("allMerchants")
        return with { $0.merchants.sorted { $0.name < $1.name } }
    }

    /// Filters the stored expenses by month, dates, merchant and kind, and records the query in
    /// `queries`.
    /// - Parameter query: The filter.
    /// - Returns: The matches, newest first.
    /// - Throws: The error `failures` holds for this call.
    func expenses(_ query: ExpenseQuery) async throws(APIError) -> [Expense] {
        try record("expenses")
        return with { state in
            state.queries.append(query)
            var found = state.expenses.filter { expense in
                (query.month.map { CalendarDate.month(of: expense.date) == $0 } ?? true)
                    && (query.from.map { expense.date >= $0 } ?? true)
                    && (query.to.map { expense.date <= $0 } ?? true)
                    && (query.merchantID.map { expense.merchant.id == $0 } ?? true)
                    && (query.kind.map { ($0 == .refund) == expense.isRefund } ?? true)
            }
            found.sort { $0.date > $1.date }
            return found
        }
    }

    /// Finds one stored expense.
    /// - Parameter id: The expense.
    /// - Returns: The expense.
    /// - Throws: `not_found` when it isn't stored, or the error `failures` holds for this call.
    func expense(id: String) async throws(APIError) -> Expense {
        try record("expense:\(id)")
        await with { $0.duringExpense }?()
        guard let found = with({ $0.expenses.first { $0.id == id } }) else {
            throw APIError.code("not_found", status: 404)
        }
        return found
    }

    /// Records the batch in `createdDrafts` but doesn't store the expenses.
    /// - Parameter drafts: The expenses to create.
    /// - Returns: A confirmed expense per draft, with ids `created0`, `created1` and so on.
    /// - Throws: The error `failures` holds for this call.
    func createExpenses(_ drafts: [ExpenseDraft]) async throws(APIError) -> [Expense] {
        try record("createExpenses")
        return with { state in
            state.createdDrafts.append(drafts)
            return drafts.enumerated().map { index, draft in
                Expense(id: "created\(index)", date: draft.date, amountCents: draft.amountCents,
                        categoryID: draft.categoryID, merchant: Merchant(id: "m", name: draft.merchantName),
                        note: draft.note, refundedExpenseID: draft.refundedExpenseID, refundedTotalCents: 0,
                        lastRefundDate: nil, confirmed: true, templateApplyID: nil)
            }
        }
    }

    /// Records the change in `expenseChanges`. Only `confirmed` and the refund link are applied.
    /// - Parameters:
    ///   - id: The expense; it must exist.
    ///   - changes: The changed fields.
    /// - Returns: The stored expense.
    /// - Throws: The error `failures` holds for this call.
    func updateExpense(id: String, _ changes: ExpenseChanges) async throws(APIError) -> Expense {
        try record("updateExpense:\(id)")
        return with { state in
            state.expenseChanges.append((id, changes))
            let index = state.expenses.firstIndex { $0.id == id }!
            if let confirmed = changes.confirmed { state.expenses[index].confirmed = confirmed }
            if let link = changes.refundedExpenseID { state.expenses[index].refundedExpenseID = link }
            return state.expenses[index]
        }
    }

    /// Removes an expense. Refunds linked to it keep their link.
    /// - Parameter id: The expense.
    /// - Throws: The error `failures` holds for this call.
    func deleteExpense(id: String) async throws(APIError) {
        try record("deleteExpense:\(id)")
        with { $0.expenses.removeAll { $0.id == id } }
    }

    /// Finds a month's stored income entries.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The entries, in stored order.
    /// - Throws: The error `failures` holds for this call.
    func incomeEntries(month: String) async throws(APIError) -> [IncomeEntry] {
        try record("incomeEntries:\(month)")
        return with { $0.income.filter { CalendarDate.month(of: $0.date) == month } }
    }

    /// Stores a confirmed income entry and records the draft in `incomeDrafts`.
    /// - Parameter draft: The entry to create.
    /// - Returns: The new entry, with id `income1`, `income2` and so on.
    /// - Throws: The error `failures` holds for this call.
    func createIncomeEntry(_ draft: IncomeEntryDraft) async throws(APIError) -> IncomeEntry {
        try record("createIncomeEntry")
        return with { state in
            state.incomeDrafts.append(draft)
            let entry = IncomeEntry(id: "income\(state.incomeDrafts.count)", date: draft.date,
                                    incomeSourceID: draft.incomeSourceID, grossCents: draft.grossCents,
                                    grossTaxableCents: draft.grossTaxableCents, netCents: draft.netCents,
                                    note: draft.note, confirmed: true, templateApplyID: nil)
            state.income.append(entry)
            return entry
        }
    }

    /// Records the change in `incomeChanges`. Only `confirmed` is applied.
    /// - Parameters:
    ///   - id: The entry; it must exist.
    ///   - changes: The changed fields.
    /// - Returns: The stored entry.
    /// - Throws: The error `failures` holds for this call.
    func updateIncomeEntry(id: String, _ changes: IncomeEntryChanges) async throws(APIError) -> IncomeEntry {
        try record("updateIncomeEntry:\(id)")
        return with { state in
            state.incomeChanges.append((id, changes))
            let index = state.income.firstIndex { $0.id == id }!
            if let confirmed = changes.confirmed { state.income[index].confirmed = confirmed }
            return state.income[index]
        }
    }

    /// Removes an income entry.
    /// - Parameter id: The entry.
    /// - Throws: The error `failures` holds for this call.
    func deleteIncomeEntry(id: String) async throws(APIError) {
        try record("deleteIncomeEntry:\(id)")
        with { $0.income.removeAll { $0.id == id } }
    }

    /// Confirms every stored expense and income entry of a month.
    /// - Parameter month: `YYYY-MM`.
    /// - Throws: The error `failures` holds for this call.
    func confirmAll(month: String) async throws(APIError) {
        try record("confirmAll:\(month)")
        with { state in
            for index in state.expenses.indices where CalendarDate.month(of: state.expenses[index].date) == month {
                state.expenses[index].confirmed = true
            }
            for index in state.income.indices where CalendarDate.month(of: state.income[index].date) == month {
                state.income[index].confirmed = true
            }
        }
    }

    // MARK: Templates

    /// Lists the stored templates.
    /// - Returns: The templates by name, with their item counts.
    /// - Throws: The error `failures` holds for this call.
    func templates() async throws(APIError) -> [TemplateSummary] {
        try record("templates")
        return with { state in
            state.templates.sorted { $0.name < $1.name }.map {
                TemplateSummary(id: $0.id, name: $0.name, expenseItemCount: $0.expenseItems.count,
                                incomeItemCount: $0.incomeItems.count, isDefault: $0.id == state.defaultTemplateID)
            }
        }
    }

    /// Finds one stored template.
    /// - Parameter id: The template.
    /// - Returns: The template with its items.
    /// - Throws: `not_found` when it isn't stored, or the error `failures` holds for this call.
    func template(id: String) async throws(APIError) -> Template {
        try record("template:\(id)")
        guard let found = with({ $0.templates.first { $0.id == id } }) else { throw APIError.code("not_found", status: 404) }
        return found
    }

    /// Stores an empty template.
    /// - Parameter name: Its name; the id is `t-` and the name.
    /// - Returns: The new template.
    /// - Throws: The error `failures` holds for this call.
    func createTemplate(name: String) async throws(APIError) -> Template {
        try record("createTemplate:\(name)")
        return with { state in
            let template = Template(id: "t-\(name)", name: name, expenseItems: [], incomeItems: [])
            state.templates.append(template)
            return template
        }
    }

    /// Renames a stored template.
    /// - Parameters:
    ///   - id: The template; it must exist.
    ///   - name: The new name.
    /// - Returns: The changed template.
    /// - Throws: The error `failures` holds for this call.
    func renameTemplate(id: String, name: String) async throws(APIError) -> Template {
        try record("renameTemplate:\(id):\(name)")
        return with { state in
            let index = state.templates.firstIndex { $0.id == id }!
            state.templates[index].name = name
            return state.templates[index]
        }
    }

    /// Makes a stored template the default.
    /// - Parameter id: The template; it must exist.
    /// - Returns: The template.
    /// - Throws: The error `failures` holds for this call.
    func setDefaultTemplate(id: String) async throws(APIError) -> Template {
        try record("setDefaultTemplate:\(id)")
        return with { state in
            state.defaultTemplateID = id
            return state.templates.first { $0.id == id }!
        }
    }

    /// Copies a stored template with its items.
    /// - Parameter id: The template; it must exist.
    /// - Returns: The copy, named "… copy", with `-copy` after the id.
    /// - Throws: The error `failures` holds for this call.
    func duplicateTemplate(id: String) async throws(APIError) -> Template {
        try record("duplicateTemplate:\(id)")
        return with { state in
            var copy = state.templates.first { $0.id == id }!
            copy = Template(id: "\(id)-copy", name: "\(copy.name) copy",
                            expenseItems: copy.expenseItems, incomeItems: copy.incomeItems)
            state.templates.append(copy)
            return copy
        }
    }

    /// Removes a template, keeping it for `restoreTemplate`.
    /// - Parameter id: The template.
    /// - Throws: The error `failures` holds for this call.
    func deleteTemplate(id: String) async throws(APIError) {
        try record("deleteTemplate:\(id)")
        with { state in
            state.deletedTemplates += state.templates.filter { $0.id == id }
            state.templates.removeAll { $0.id == id }
        }
    }

    /// Puts a deleted template back.
    /// - Parameter id: The template.
    /// - Returns: The template.
    /// - Throws: `not_found` when it wasn't deleted, or the error `failures` holds for this call.
    func restoreTemplate(id: String) async throws(APIError) -> Template {
        try record("restoreTemplate:\(id)")
        let restored: Template? = with { state in
            guard let index = state.deletedTemplates.firstIndex(where: { $0.id == id }) else { return nil }
            let template = state.deletedTemplates.remove(at: index)
            state.templates.append(template)
            return template
        }
        guard let restored else { throw APIError.code("not_found", status: 404) }
        return restored
    }

    /// Adds an expense item to a stored template and records the draft in `templateDrafts`.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - draft: The item to create.
    /// - Returns: The new item.
    /// - Throws: The error `failures` holds for this call.
    func createExpenseItem(templateID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        try record("createExpenseItem:\(templateID)")
        return with { state in
            state.templateDrafts.append(draft)
            let index = state.templates.firstIndex { $0.id == templateID }!
            let item = TemplateExpenseItem(id: "ei\(state.templateDrafts.count)", categoryID: draft.categoryID,
                                           merchant: Merchant(id: "m", name: draft.merchantName),
                                           dayOfMonth: draft.dayOfMonth, amountCents: draft.amountCents,
                                           note: draft.note, sortOrder: state.templates[index].expenseItems.count)
            state.templates[index].expenseItems.append(item)
            return item
        }
    }

    /// Changes a stored expense item and records the draft in `templateDrafts`.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - itemID: The item; it must exist.
    ///   - draft: Its new values.
    /// - Returns: The changed item.
    /// - Throws: The error `failures` holds for this call.
    func updateExpenseItem(templateID: String, itemID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        try record("updateExpenseItem:\(itemID)")
        return with { state in
            state.templateDrafts.append(draft)
            let index = state.templates.firstIndex { $0.id == templateID }!
            let at = state.templates[index].expenseItems.firstIndex { $0.id == itemID }!
            state.templates[index].expenseItems[at].categoryID = draft.categoryID
            state.templates[index].expenseItems[at].merchant = Merchant(id: "m", name: draft.merchantName)
            state.templates[index].expenseItems[at].dayOfMonth = draft.dayOfMonth
            state.templates[index].expenseItems[at].amountCents = draft.amountCents
            state.templates[index].expenseItems[at].note = draft.note
            return state.templates[index].expenseItems[at]
        }
    }

    /// Removes an expense item.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - itemID: The item.
    /// - Throws: The error `failures` holds for this call.
    func deleteExpenseItem(templateID: String, itemID: String) async throws(APIError) {
        try record("deleteExpenseItem:\(itemID)")
        with { state in
            let index = state.templates.firstIndex { $0.id == templateID }!
            state.templates[index].expenseItems.removeAll { $0.id == itemID }
        }
    }

    /// Adds an income item to a stored template and records the draft in `templateIncomeDrafts`.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - draft: The item to create.
    /// - Returns: The new item.
    /// - Throws: The error `failures` holds for this call.
    func createIncomeItem(templateID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        try record("createIncomeItem:\(templateID)")
        return with { state in
            state.templateIncomeDrafts.append(draft)
            let index = state.templates.firstIndex { $0.id == templateID }!
            let item = TemplateIncomeItem(id: "ii\(state.templateIncomeDrafts.count)", incomeSourceID: draft.incomeSourceID,
                                          dayOfMonth: draft.dayOfMonth, grossCents: draft.grossCents,
                                          grossTaxableCents: draft.grossTaxableCents, netCents: draft.netCents,
                                          note: draft.note, sortOrder: state.templates[index].incomeItems.count)
            state.templates[index].incomeItems.append(item)
            return item
        }
    }

    /// Changes a stored income item and records the draft in `templateIncomeDrafts`.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - itemID: The item; it must exist.
    ///   - draft: Its new values.
    /// - Returns: The changed item.
    /// - Throws: The error `failures` holds for this call.
    func updateIncomeItem(templateID: String, itemID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        try record("updateIncomeItem:\(itemID)")
        return with { state in
            state.templateIncomeDrafts.append(draft)
            let index = state.templates.firstIndex { $0.id == templateID }!
            let at = state.templates[index].incomeItems.firstIndex { $0.id == itemID }!
            state.templates[index].incomeItems[at].incomeSourceID = draft.incomeSourceID
            state.templates[index].incomeItems[at].dayOfMonth = draft.dayOfMonth
            state.templates[index].incomeItems[at].grossCents = draft.grossCents
            state.templates[index].incomeItems[at].grossTaxableCents = draft.grossTaxableCents
            state.templates[index].incomeItems[at].netCents = draft.netCents
            state.templates[index].incomeItems[at].note = draft.note
            return state.templates[index].incomeItems[at]
        }
    }

    /// Removes an income item.
    /// - Parameters:
    ///   - templateID: The template; it must exist.
    ///   - itemID: The item.
    /// - Throws: The error `failures` holds for this call.
    func deleteIncomeItem(templateID: String, itemID: String) async throws(APIError) {
        try record("deleteIncomeItem:\(itemID)")
        with { state in
            let index = state.templates.firstIndex { $0.id == templateID }!
            state.templates[index].incomeItems.removeAll { $0.id == itemID }
        }
    }

    /// Like the API: `addMissing` skips items the month has, `replaceMonth` keeps a snapshot; copies are unconfirmed.
    /// - Parameters:
    ///   - month: `YYYY-MM`.
    ///   - templateID: The template.
    ///   - mode: Add missing items or replace the month.
    /// - Returns: The apply, with how many items were skipped and entries removed.
    /// - Throws: `not_found` when the template isn't stored, or the error `failures` holds for this
    ///   call.
    func applyTemplate(month: String, templateID: String, mode: ApplyMode) async throws(APIError) -> TemplateApplyResult {
        try record("applyTemplate:\(month):\(templateID):\(mode.rawValue)")
        let result: TemplateApplyResult? = with { state in
            state.applyRequests.append((month, templateID, mode))
            guard let template = state.templates.first(where: { $0.id == templateID }) else { return nil }
            let id = "apply\(state.applyRequests.count)"
            var expenses = state.expenses.filter { CalendarDate.month(of: $0.date) == month }
            var income = state.income.filter { CalendarDate.month(of: $0.date) == month }
            var removed = (expenses: 0, income: 0)
            if mode == .replaceMonth {
                removed = (expenses.count, income.count)
                if removed.expenses + removed.income > 0 { state.snapshots[id] = (expenses, income) }
                state.expenses.removeAll { CalendarDate.month(of: $0.date) == month }
                state.income.removeAll { CalendarDate.month(of: $0.date) == month }
                expenses = []
                income = []
            }
            let last = CalendarDate.daysInMonth(year: CalendarDate.year(of: month), month: Int(month.suffix(2)) ?? 1)
            /// A copy's date in the month.
            /// - Parameter day: The item's day of month; one past the month's end becomes its last
            ///   day.
            /// - Returns: `YYYY-MM-DD`.
            func date(_ day: Int) -> String { "\(month)-\(day < 10 ? "0" : "")\(min(day, last))" }
            var created = (expenses: 0, income: 0)
            for item in template.expenseItems {
                if let found = expenses.firstIndex(where: {
                    $0.categoryID == item.categoryID && $0.merchant.name == item.merchant.name && !$0.isRefund
                }) {
                    expenses.remove(at: found)
                    continue
                }
                created.expenses += 1
                state.expenses.append(Expense(id: "\(id)-e\(item.id)", date: date(item.dayOfMonth), amountCents: item.amountCents,
                                              categoryID: item.categoryID, merchant: item.merchant, note: item.note,
                                              refundedExpenseID: nil, refundedTotalCents: 0, lastRefundDate: nil,
                                              confirmed: false, templateApplyID: id))
            }
            for item in template.incomeItems {
                if let found = income.firstIndex(where: { $0.incomeSourceID == item.incomeSourceID }) {
                    income.remove(at: found)
                    continue
                }
                created.income += 1
                state.income.append(IncomeEntry(id: "\(id)-i\(item.id)", date: date(item.dayOfMonth),
                                                incomeSourceID: item.incomeSourceID, grossCents: item.grossCents,
                                                grossTaxableCents: item.grossTaxableCents, netCents: item.netCents,
                                                note: item.note, confirmed: false, templateApplyID: id))
            }
            let count = created.expenses + created.income
            let apply = TemplateApply(id: id, templateID: templateID, templateName: template.name, month: month,
                                      createdExpenseCount: created.expenses, createdIncomeEntryCount: created.income,
                                      unconfirmedCount: count, restorable: state.snapshots[id] != nil)
            state.applies.insert(apply, at: 0)
            let total = template.expenseItems.count + template.incomeItems.count
            return TemplateApplyResult(apply: apply, skippedCount: total - count,
                                       removedExpenseCount: removed.expenses, removedIncomeEntryCount: removed.income)
        }
        guard let result else { throw APIError.code("not_found", status: 404) }
        return result
    }

    /// Lists a month's applies.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The applies, newest first, with their unconfirmed copies counted now.
    /// - Throws: The error `failures` holds for this call.
    func templateApplies(month: String) async throws(APIError) -> [TemplateApply] {
        try record("templateApplies:\(month)")
        return with { state in
            state.applies.filter { $0.month == month }.map { apply in
                var apply = apply
                apply.unconfirmedCount = state.expenses.count { $0.templateApplyID == apply.id && !$0.confirmed }
                    + state.income.count { $0.templateApplyID == apply.id && !$0.confirmed }
                return apply
            }
        }
    }

    /// Undoes an apply. With a snapshot it removes every copy and puts the old entries back;
    /// without one it removes only unconfirmed copies.
    /// - Parameter id: The apply.
    /// - Returns: How many entries were removed and restored.
    /// - Throws: The error `failures` holds for this call.
    func undoTemplateApply(id: String) async throws(APIError) -> TemplateUndoResult {
        try record("undoTemplateApply:\(id)")
        return with { state in
            let snapshot = state.snapshots.removeValue(forKey: id)
            /// Tells whether the undo removes an entry.
            /// - Parameters:
            ///   - applyID: The apply that made it, or nil.
            ///   - confirmed: Whether it is confirmed.
            /// - Returns: True for this apply's copies; confirmed ones only when there is a
            ///   snapshot.
            func removes(_ applyID: String?, _ confirmed: Bool) -> Bool {
                applyID == id && (snapshot != nil || !confirmed)
            }
            let expenses = state.expenses.count { removes($0.templateApplyID, $0.confirmed) }
            let income = state.income.count { removes($0.templateApplyID, $0.confirmed) }
            state.expenses.removeAll { removes($0.templateApplyID, $0.confirmed) }
            state.income.removeAll { removes($0.templateApplyID, $0.confirmed) }
            state.expenses += snapshot?.expenses ?? []
            state.income += snapshot?.income ?? []
            if let index = state.applies.firstIndex(where: { $0.id == id }) { state.applies[index].restorable = false }
            return TemplateUndoResult(removedExpenseCount: expenses, removedIncomeEntryCount: income,
                                      restoredExpenseCount: snapshot?.expenses.count ?? 0,
                                      restoredIncomeEntryCount: snapshot?.income.count ?? 0)
        }
    }
    // MARK: Summaries

    /// Gives a month's scripted figures.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The summary in `monthly`, or an empty one with the stored sources and categories.
    /// - Throws: The error `failures` holds for this call.
    func monthlySummary(month: String) async throws(APIError) -> MonthlySummary {
        try record("monthlySummary:\(month)")
        return with { state in
            state.monthly[month] ?? MonthlySummary(
                month: month,
                sources: state.sources.map { MonthlySummary.Source(id: $0.id, name: $0.name, isProtected: $0.isProtected, totals: .zero) },
                combined: .zero,
                categories: state.categories.map {
                    MonthlySummary.Category(id: $0.id, name: $0.name, color: $0.color, isSaving: $0.isSaving,
                                            isProtected: $0.isProtected, totalCents: 0, expenseCount: 0, refundCount: 0,
                                            previousMonthTotalCents: 0)
                },
                totalCents: 0, savingCents: 0, previousMonthTotalCents: 0, leftOverCents: 0,
                unconfirmedExpenseCount: 0, unconfirmedIncomeCount: 0, applies: [], isEmpty: true)
        }
    }

    /// Gives a year's scripted figures.
    /// - Parameter year: The year.
    /// - Returns: The summary in `yearly`, or twelve empty months.
    /// - Throws: The error `failures` holds for this call.
    func yearlySummary(year: Int) async throws(APIError) -> YearlySummary {
        try record("yearlySummary:\(year)")
        return with { state in
            state.yearly[year] ?? YearlySummary(
                year: year,
                months: (1...12).map { index in
                    YearlySummary.Month(month: "\(year)-\(index < 10 ? "0" : "")\(index)", grossCents: 0,
                                        grossTaxableCents: 0, netCents: 0, spentCents: 0, savingCents: 0,
                                        leftOverCents: 0, hasEntries: false)
                },
                categories: [], totals: .init(grossCents: 0, grossTaxableCents: 0, netCents: 0, spentCents: 0,
                                              savingCents: 0, leftOverCents: 0),
                averageMonthCount: 0)
        }
    }

    // MARK: Trends

    /// Logs the call.
    /// - Returns: The stored trends.
    /// - Throws: The error `failures` holds for this call.
    func savedTrends() async throws(APIError) -> [SavedTrend] {
        try record("savedTrends")
        return with { $0.savedTrends }
    }

    /// Like the API: names are unique per user, case-insensitively.
    /// Records the draft in `trendDrafts`.
    /// - Parameter draft: The trend to create.
    /// - Returns: The new trend; its id is `trend-` and the name.
    /// - Throws: `name_taken` for a name in use, or the error `failures` holds for this call.
    func createSavedTrend(_ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        try record("createSavedTrend:\(draft.name)")
        let created: SavedTrend? = with { state in
            state.trendDrafts.append(draft)
            guard !state.savedTrends.contains(where: { $0.name.lowercased() == draft.name.lowercased() }) else { return nil }
            let trend = SavedTrend(id: "trend-\(draft.name)", name: draft.name, matchType: draft.matchType,
                                   merchantID: draft.merchantID, categoryID: draft.categoryID, matchText: draft.matchText,
                                   splitByCategory: draft.splitByCategory, range: draft.range, sinceDate: draft.sinceDate,
                                   measure: draft.measure, sortOrder: state.savedTrends.count)
            state.savedTrends.append(trend)
            return trend
        }
        guard let created else {
            var error = APIError.code("name_taken", status: 409)
            error.details = [APIError.Detail(field: "name", issue: "A trend with this name already exists.")]
            throw error
        }
        return created
    }

    /// Like the API: the name must stay unique; an unknown id is `not_found`.
    /// Records the draft in `trendUpdates`.
    /// - Parameters:
    ///   - id: The trend.
    ///   - draft: Its new values.
    /// - Returns: The changed trend.
    /// - Throws: `not_found`, `name_taken`, or the error `failures` holds for this call.
    func updateSavedTrend(id: String, _ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        try record("updateSavedTrend:\(id)")
        let result: Result<SavedTrend, APIError> = with { state in
            state.trendUpdates.append((id, draft))
            guard let index = state.savedTrends.firstIndex(where: { $0.id == id }) else {
                return .failure(APIError.code("not_found", status: 404))
            }
            guard !state.savedTrends.contains(where: { $0.id != id && $0.name.lowercased() == draft.name.lowercased() }) else {
                var error = APIError.code("name_taken", status: 409)
                error.details = [APIError.Detail(field: "name", issue: "A trend with this name already exists.")]
                return .failure(error)
            }
            let trend = SavedTrend(id: id, name: draft.name, matchType: draft.matchType, merchantID: draft.merchantID,
                                   categoryID: draft.categoryID, matchText: draft.matchText,
                                   splitByCategory: draft.splitByCategory, range: draft.range,
                                   sinceDate: draft.sinceDate, measure: draft.measure,
                                   sortOrder: state.savedTrends[index].sortOrder)
            state.savedTrends[index] = trend
            return .success(trend)
        }
        return try result.get()
    }

    /// Removes a stored trend.
    /// - Parameter id: The trend.
    /// - Throws: The error `failures` holds for this call.
    func deleteSavedTrend(id: String) async throws(APIError) {
        try record("deleteSavedTrend:\(id)")
        with { $0.savedTrends.removeAll { $0.id == id } }
    }

    /// Zero-filled months from `from` through `to`, with any scripted buckets laid over them
    /// (and over each scripted series when split).
    /// Records the query in `trendQueries`.
    /// - Parameter query: Its merchant, else category, else text is the key the figures are
    ///   scripted under.
    /// - Returns: The figures; series only for a split.
    /// - Throws: The error `failures` holds for this call.
    func customTrend(_ query: CustomTrendQuery) async throws(APIError) -> CustomTrend {
        let key = query.merchantID ?? query.categoryID ?? query.text ?? ""
        try record("customTrend:\(key)")
        return with { state in
            state.trendQueries.append(query)
            /// Lays buckets over the query's months.
            /// - Parameter scripted: The buckets; ones outside the query are dropped.
            /// - Returns: One bucket per month, zero where none is scripted.
            func filled(_ scripted: [TrendBucket]) -> [TrendBucket] {
                var month = CalendarDate.month(of: query.from)
                var buckets: [TrendBucket] = []
                while month <= CalendarDate.month(of: query.to) {
                    buckets.append(scripted.first { $0.period == month } ?? TrendBucket(period: month, totalCents: 0, count: 0))
                    month = CalendarDate.shiftMonth(month, by: 1)
                }
                return buckets
            }
            let series: [CustomTrend.Series] = query.splitByCategory ? (state.trendSeries[key] ?? []).map { series in
                var series = series
                series.buckets = filled(series.buckets)
                return series
            } : []
            return CustomTrend(buckets: filled(state.trendBuckets[key] ?? []), series: series,
                               lastDate: state.trendLastDates[key])
        }
    }

    /// Gives a year's scripted trends.
    /// - Parameter year: The year.
    /// - Returns: The trends in `categoryTrends`, or all zeros without categories.
    /// - Throws: The error `failures` holds for this call.
    func categoryTrends(year: Int, labelID: String?) async throws(APIError) -> CategoryTrends {
        try record("categoryTrends:\(year)")
        return with { state in
            state.categoryTrends[year] ?? CategoryTrends(
                year: year,
                allSpending: CategoryTrends.Series(categoryID: nil, name: "All spending", color: nil, isSaving: false,
                                                   thisYearCents: Array(repeating: 0, count: 12),
                                                   lastYearCents: Array(repeating: 0, count: 12)),
                categories: [])
        }
    }

    // MARK: Export

    /// Records the format in `exportFormats`.
    /// - Parameter format: CSV or Excel.
    /// - Returns: The scripted file.
    /// - Throws: The error `failures` holds for this call.
    func exportData(format: ExportFormat) async throws(APIError) -> ExportFile {
        try record("exportData:\(format.rawValue)")
        return with { state in
            state.exportFormats.append(format)
            return state.exportFile
        }
    }

    // MARK: Import

    /// Logs the call.
    /// - Returns: The scripted file.
    /// - Throws: The error `failures` holds for this call.
    func downloadImportTemplate() async throws(APIError) -> ImportFile {
        try record("downloadImportTemplate")
        return with { $0.importFile }
    }

    /// Records the file in `uploadedFiles`.
    /// - Parameters:
    ///   - fileName: Its name.
    ///   - data: Its bytes; only the size is kept.
    /// - Returns: The scripted import.
    /// - Throws: The error `failures` holds for this call.
    func uploadImport(fileName: String, data: Data) async throws(APIError) -> ImportDetail {
        try record("uploadImport")
        return with { state in
            state.uploadedFiles.append((fileName, data.count))
            return state.importDetail
        }
    }

    /// Lists the scripted import history.
    /// - Parameter status: Only imports in this status, or nil for all.
    /// - Returns: The imports.
    /// - Throws: The error `failures` holds for this call.
    func listImports(status: ImportStatus?) async throws(APIError) -> [ImportSummary] {
        try record("listImports:\(status?.rawValue ?? "all")")
        return with { state in
            status == nil ? state.importHistory : state.importHistory.filter { $0.status == status }
        }
    }

    /// Logs the call.
    /// - Parameter id: Ignored.
    /// - Returns: The scripted import, as start, cancel and undo left it.
    /// - Throws: The error `failures` holds for this call.
    func getImport(id: String) async throws(APIError) -> ImportDetail {
        try record("getImport")
        return with { $0.importDetail }
    }

    /// Logs the call only.
    /// - Parameter id: Ignored.
    /// - Throws: The error `failures` holds for this call.
    func discardImport(id: String) async throws(APIError) { try record("discardImport") }

    /// Logs the call.
    /// - Parameter id: Ignored.
    /// - Returns: The scripted file.
    /// - Throws: The error `failures` holds for this call.
    func downloadImportProblems(id: String) async throws(APIError) -> ImportFile {
        try record("downloadImportProblems")
        return with { $0.importFile }
    }

    /// Marks the scripted import as running.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: The error `failures` holds for this call.
    func startImport(id: String) async throws(APIError) -> ImportDetail {
        try record("startImport")
        return with { state in
            state.importDetail.summary.status = .running
            return state.importDetail
        }
    }

    /// Marks the scripted import as cancelled, with no entries.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: The error `failures` holds for this call.
    func cancelImport(id: String) async throws(APIError) -> ImportDetail {
        try record("cancelImport")
        return with { state in
            state.importDetail.summary.status = .cancelled
            state.importDetail.summary.entriesImported = 0
            return state.importDetail
        }
    }

    /// Marks the scripted import as undone, with no entries.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: The error `failures` holds for this call.
    func undoImport(id: String) async throws(APIError) -> ImportDetail {
        try record("undoImport")
        return with { state in
            state.importDetail.summary.status = .undone
            state.importDetail.summary.entriesImported = 0
            return state.importDetail
        }
    }

    // MARK: Import review

    /// Pages through the stored rows and records the page size in `rowPageSizes`.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - filter: Which rows to list.
    ///   - page: The page, from 1.
    ///   - pageSize: Rows per page.
    /// - Returns: The page, with how many rows match.
    /// - Throws: The error `failures` holds for this call.
    func listImportRows(id: String, filter: ImportRowFilter, page: Int, pageSize: Int) async throws(APIError) -> ImportRowPage {
        try record("listImportRows")
        return with { state in
            state.rowPageSizes.append(pageSize)
            let matching = state.importRows.filter { Self.matches($0, filter) }
            let start = min((page - 1) * pageSize, matching.count)
            let items = Array(matching[start..<min(start + pageSize, matching.count)])
            return ImportRowPage(items: items, page: page, pageSize: pageSize, total: matching.count)
        }
    }

    /// Edits the matching rows and records the request in `editRequests`. Amounts aren't applied,
    /// and rows aren't checked again.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: The rows, listed or by filter.
    ///   - changes: The changed fields.
    /// - Returns: How many rows matched and changed.
    /// - Throws: The error `failures` holds for this call.
    func editImportRows(id: String, target: ImportRowTarget, changes: ImportRowChanges) async throws(APIError) -> ImportEditResult {
        try record("editImportRows")
        return mutate(target, request: "edit") { row in
            var edited = row
            if let merchant = changes.merchant { edited.merchant = merchant }
            if let category = changes.category { edited.category = category }
            if let source = changes.source { edited.source = source }
            if let note = changes.note { edited.note = note.isEmpty ? nil : note }
            if case .exact(let date) = changes.date { edited.date = date }
            if case .dayOfMonth(let day) = changes.date, let date = row.date {
                edited.date = String(date.prefix(8)) + (day < 10 ? "0\(day)" : "\(day)")
            }
            edited.edited = edited != row
            return edited
        } record: { $0.editRequests.append((target, changes)) }
    }

    /// Marks the matching rows as skipped.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: The rows, listed or by filter.
    /// - Returns: How many rows matched and changed.
    /// - Throws: The error `failures` holds for this call.
    func skipImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try record("skipImportRows")
        return mutate(target, request: "skip") { var row = $0; row.status = .skipped; return row }
    }

    /// Puts skipped rows back to ready, or to problem when they have issues.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: The rows, listed or by filter.
    /// - Returns: How many rows matched and changed.
    /// - Throws: The error `failures` holds for this call.
    func restoreImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try record("restoreImportRows")
        return mutate(target, request: "restore") { var row = $0; if row.status == .skipped { row.status = row.issues.isEmpty ? .ready : .problem }; return row }
    }

    /// Clears the edited mark of the matching rows. Their values stay.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: The rows, listed or by filter.
    /// - Returns: How many rows matched and changed.
    /// - Throws: The error `failures` holds for this call.
    func revertImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult {
        try record("revertImportRows")
        return mutate(target, request: "revert") { var row = $0; row.edited = false; return row }
    }

    /// Tells whether the rows can be undone or redone.
    /// - Parameter id: Ignored.
    /// - Returns: The history, without its steps.
    /// - Throws: The error `failures` holds for this call.
    func listImportEdits(id: String) async throws(APIError) -> ImportEditHistory {
        try record("listImportEdits")
        return with { Self.history($0) }
    }

    /// Puts the rows back as they were before the last change.
    /// - Parameter id: Ignored.
    /// - Returns: One changed row, or none when there is nothing to undo.
    /// - Throws: The error `failures` holds for this call.
    func undoImportEdit(id: String) async throws(APIError) -> ImportEditResult {
        try record("undoImportEdit")
        return with { state in
            guard let previous = state.undoStack.popLast() else { return Self.result(state, changed: 0) }
            state.redoStack.append(state.importRows)
            state.importRows = previous
            return Self.result(state, changed: 1)
        }
    }

    /// Repeats the change undone last.
    /// - Parameter id: Ignored.
    /// - Returns: One changed row, or none when there is nothing to redo.
    /// - Throws: The error `failures` holds for this call.
    func redoImportEdit(id: String) async throws(APIError) -> ImportEditResult {
        try record("redoImportEdit")
        return with { state in
            guard let next = state.redoStack.popLast() else { return Self.result(state, changed: 0) }
            state.undoStack.append(state.importRows)
            state.importRows = next
            return Self.result(state, changed: 1)
        }
    }

    /// Changes the matching rows as one step that can be undone.
    /// - Parameters:
    ///   - target: The rows, listed or by filter.
    ///   - request: The name to log in `rowRequests`.
    ///   - change: Returns a row's new version.
    ///   - record: Notes the request in the data first, or nil.
    /// - Returns: How many rows matched and changed. Without a change the undo history stays as it
    ///   was.
    private func mutate(_ target: ImportRowTarget, request: String, _ change: (ImportReviewRow) -> ImportReviewRow,
                        record: ((inout State) -> Void)? = nil) -> ImportEditResult {
        with { state in
            state.rowRequests.append(request)
            record?(&state)
            let before = state.importRows
            var matched = 0, changed = 0
            for index in state.importRows.indices {
                let row = state.importRows[index]
                let hit: Bool
                switch target {
                case .rows(let refs): hit = refs.contains(row.ref)
                case .filter(let filter): hit = Self.matches(row, filter)
                }
                guard hit else { continue }
                matched += 1
                let updated = change(row)
                if updated != row { changed += 1; state.importRows[index] = updated }
            }
            if changed > 0 {
                state.undoStack.append(before)
                state.redoStack = []
            }
            var result = Self.result(state, changed: changed)
            result.matched = matched
            result.unchanged = matched - changed
            return result
        }
    }

    /// Tells whether a row passes the review's filter.
    /// - Parameters:
    ///   - row: The row.
    ///   - filter: Sheet, status, year, month and text.
    /// - Returns: True when it passes them all.
    private static func matches(_ row: ImportReviewRow, _ filter: ImportRowFilter) -> Bool {
        if let sheet = filter.sheet, row.sheet != sheet { return false }
        if let status = filter.status, row.status != status { return false }
        if let year = filter.year, row.date.map({ CalendarDate.year(of: $0) }) != year { return false }
        if let month = filter.month, row.date.flatMap({ Int($0.dropFirst(5).prefix(2)) }) != month { return false }
        if !filter.query.isEmpty {
            let text = [row.merchant, row.category, row.source, row.note].compactMap { $0 }.joined(separator: " ").lowercased()
            if !text.contains(filter.query.lowercased()) { return false }
        }
        return true
    }

    /// The history as far as the tests need it.
    /// - Parameter state: The fake's data.
    /// - Returns: Whether undo and redo are possible, without the steps.
    private static func history(_ state: State) -> ImportEditHistory {
        ImportEditHistory(items: [], canUndo: !state.undoStack.isEmpty, canRedo: !state.redoStack.isEmpty, trimmed: false)
    }

    /// A review action's result, with the rows counted again by status.
    /// - Parameters:
    ///   - state: The fake's data.
    ///   - changed: How many rows changed; also given as matched.
    /// - Returns: The result.
    private static func result(_ state: State, changed: Int) -> ImportEditResult {
        var summary = state.importDetail.summary
        summary.rowsReady = state.importRows.filter { $0.status == .ready }.count
        summary.rowsWithProblems = state.importRows.filter { $0.status == .problem }.count
        summary.rowsSkipped = state.importRows.filter { $0.status == .skipped }.count
        return ImportEditResult(matched: changed, changed: changed, unchanged: 0, stillWithProblems: summary.rowsWithProblems,
                                history: history(state), summary: summary)
    }

    // MARK: Merchants

    /// Logs the call.
    /// - Parameter name: Ignored.
    /// - Returns: The scripted names.
    /// - Throws: The error `failures` holds for this call.
    func similarMerchants(name: String) async throws(APIError) -> [String] {
        try record("similarMerchants")
        return with { $0.similarMerchants }
    }

    /// Finds stored merchants whose name contains a text, ignoring case, and records it in
    /// `merchantSearches`.
    /// - Parameter search: The text; empty finds all.
    /// - Returns: The merchants, by name.
    /// - Throws: The error `failures` holds for this call.
    func merchantList(search: String) async throws(APIError) -> [MerchantSummary] {
        try record("merchantList:\(search)")
        return with { state in
            state.merchantSearches.append(search)
            let text = search.trimmingCharacters(in: .whitespaces).lowercased()
            return state.merchantSummaries
                .filter { text.isEmpty || $0.name.lowercased().contains(text) }
                .sorted { $0.name.lowercased() < $1.name.lowercased() }
        }
    }

    /// Logs the call.
    /// - Returns: The scripted pairs.
    /// - Throws: The error `failures` holds for this call.
    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion] {
        try record("merchantSuggestions")
        return with { $0.merchantSuggestions }
    }

    /// Removes a scripted pair and records it in `dismissals`.
    /// - Parameter ids: The pair's ids, in its order.
    /// - Throws: The error `failures` holds for this call.
    func dismissMerchantSuggestion(ids: [String]) async throws(APIError) {
        try record("dismissMerchantSuggestion")
        with { state in
            state.dismissals.append(ids)
            state.merchantSuggestions.removeAll { $0.ids == ids }
        }
    }

    /// Like the API: another merchant's name (case-insensitively) is `name_taken`.
    /// - Parameters:
    ///   - id: The merchant.
    ///   - name: The new name.
    /// - Returns: The renamed merchant.
    /// - Throws: `name_taken`, also for an unknown id, or the error `failures` holds for this call.
    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant {
        try record("renameMerchant:\(id):\(name)")
        let renamed: Merchant? = with { state in
            guard !state.merchantSummaries.contains(where: { $0.id != id && $0.name.lowercased() == name.lowercased() }),
                  let index = state.merchantSummaries.firstIndex(where: { $0.id == id }) else { return nil }
            state.merchantSummaries[index].name = name
            return Merchant(id: id, name: name)
        }
        guard let renamed else { throw APIError.code("name_taken", status: 409) }
        return renamed
    }

    /// Like the API: the first id is kept and takes the others' entries.
    /// Records the merge in `merges`.
    /// - Parameters:
    ///   - ids: The merchants; the first must exist.
    ///   - name: The merged merchant's name.
    /// - Returns: The kept merchant, how many entries moved, and the undo id `u1`.
    /// - Throws: `merge_needs_two` for fewer than two ids, or the error `failures` holds for this
    ///   call.
    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult {
        try record("mergeMerchants")
        guard ids.count >= 2 else { throw APIError.code("merge_needs_two", status: 400) }
        return with { state in
            state.merges.append((ids, name))
            let others = state.merchantSummaries.filter { ids.dropFirst().contains($0.id) }
            let moved = others.reduce(0) { $0 + $1.entryCount }
            state.merchantSummaries.removeAll { ids.dropFirst().contains($0.id) }
            let index = state.merchantSummaries.firstIndex { $0.id == ids[0] }!
            state.merchantSummaries[index].name = name
            state.merchantSummaries[index].entryCount += moved
            return MerchantMergeResult(merchant: Merchant(id: ids[0], name: name), entriesChanged: moved,
                                       savedTrendsChanged: 0, undoID: "u1")
        }
    }

    /// Records the call only: tests set `failures` for the refusals.
    /// - Parameter id: The merge.
    /// - Returns: Always four changed entries.
    /// - Throws: The error `failures` holds for this call.
    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult {
        try record("undoMerchantMerge:\(id)")
        return MerchantMergeUndoResult(entriesChanged: 4, savedTrendsChanged: 0)
    }

    /// Like the API: one in use is `merchant_in_use`; an unknown id is `not_found`.
    /// - Parameter id: The merchant.
    /// - Throws: `merchant_in_use`, `not_found`, or the error `failures` holds for this call.
    func deleteMerchant(id: String) async throws(APIError) {
        try record("deleteMerchant:\(id)")
        let outcome: String? = with { state in
            guard let index = state.merchantSummaries.firstIndex(where: { $0.id == id }) else { return "not_found" }
            if state.merchantSummaries[index].isInUse { return "merchant_in_use" }
            state.merchantSummaries.remove(at: index)
            return nil
        }
        if let outcome { throw APIError.code(outcome, status: outcome == "not_found" ? 404 : 409) }
    }

    // MARK: Settings

    /// Applies the changed profile fields and records them in `accountChanges`.
    /// - Parameter changes: The changed fields.
    /// - Returns: The changed account.
    /// - Throws: The error `failures` holds for this call.
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account {
        try record("updateMe")
        return with {
            $0.accountChanges.append(changes)
            if let name = changes.displayName { $0.account.displayName = name }
            if let email = changes.email { $0.account.email = email }
            return $0.account
        }
    }

    /// Logs the call.
    /// - Returns: The stored sessions.
    /// - Throws: The error `failures` holds for this call.
    func sessions() async throws(APIError) -> [UserSession] {
        try record("sessions")
        return with { $0.sessions }
    }

    /// Removes a session.
    /// - Parameter id: The session.
    /// - Throws: The error `failures` holds for this call.
    func revokeSession(id: String) async throws(APIError) {
        try record("revokeSession:\(id)")
        with { $0.sessions.removeAll { $0.id == id } }
    }

    /// Removes every session but the current one.
    /// - Returns: How many were removed.
    /// - Throws: The error `failures` holds for this call.
    func revokeOtherSessions() async throws(APIError) -> Int {
        try record("revokeOtherSessions")
        return with {
            let others = $0.sessions.filter { !$0.isCurrent }.count
            $0.sessions.removeAll { !$0.isCurrent }
            return others
        }
    }

    /// Logs the call.
    /// - Returns: The stored preferences.
    /// - Throws: The error `failures` holds for this call.
    func preferences() async throws(APIError) -> Preferences {
        try record("preferences")
        return with { $0.preferences }
    }

    /// Like the API: only exactly `DELETE` deletes.
    /// It empties the entries, templates, merchants, trends and imports.
    /// - Parameter confirm: The typed word.
    /// - Returns: How many of each were removed.
    /// - Throws: `confirmation_required` for any other word, or the error `failures` holds for this
    ///   call.
    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult {
        try record("deleteAllData")
        guard confirm == "DELETE" else { throw APIError.code("confirmation_required", status: 400) }
        return with { state in
            state.deleteAllConfirms.append(confirm)
            let result = DeleteAllDataResult(expenses: state.expenses.count, incomeEntries: state.income.count,
                                             templates: state.templates.count, merchants: state.merchantSummaries.count,
                                             savedTrends: state.savedTrends.count, imports: state.importHistory.count)
            state.expenses = []
            state.income = []
            state.templates = []
            state.merchantSummaries = []
            state.savedTrends = []
            state.importHistory = []
            return result
        }
    }

    /// Applies the changed preferences and records them in `preferenceUpdates`.
    /// - Parameter update: The changed preferences.
    /// - Returns: The stored preferences.
    /// - Throws: The error `failures` holds for this call.
    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences {
        try record("updatePreferences")
        return with {
            $0.preferenceUpdates.append(update)
            $0.preferences = $0.preferences.applying(update)
            return $0.preferences
        }
    }

    // MARK: Search and bulk edit

    /// Finds stored entries by kind and text, and records the request in `searchRequests` and
    /// `searchSorts`.
    /// - Parameters:
    ///   - filter: The search; only its kind and text are used.
    ///   - sort: Only recorded; the entries keep their stored order.
    ///   - cursor: Where to start, as a number in text, or nil for the first page.
    ///   - limit: Entries per page.
    /// - Returns: The page, with counts over every match.
    /// - Throws: The error `failures` holds for this call.
    func searchEntries(_ filter: SearchFilter, sort: SearchSort, cursor: String?, limit: Int) async throws(APIError) -> SearchPage {
        try record("searchEntries")
        return with { state in
            state.searchRequests.append((filter, cursor, limit))
            state.searchSorts.append(sort)
            let needle = filter.query.lowercased()
            let matching = state.searchEntries.filter { entry in
                (filter.kind == nil || filter.kind == entry.kind)
                    && (needle.isEmpty || (entry.merchant ?? "").lowercased().contains(needle) || entry.note.lowercased().contains(needle))
            }
            let start = cursor.flatMap(Int.init) ?? 0
            let end = min(start + limit, matching.count)
            let items = Array(matching[min(start, matching.count)..<end])
            let expenses = matching.filter { $0.kind == .expense }.count
            return SearchPage(items: items, nextCursor: end < matching.count ? String(end) : nil,
                              counts: SearchCounts(expenses: expenses, income: matching.count - expenses, total: matching.count),
                              merchants: needle.isEmpty ? [] : state.searchMerchants)
        }
    }

    /// Logs the call.
    /// - Returns: The edit history.
    /// - Throws: The error `failures` holds for this call.
    func listBulkEdits() async throws(APIError) -> BulkEditHistory {
        try record("listBulkEdits")
        return with { $0.bulkHistory }
    }

    /// Records the request in `bulkRequests` and counts the entries; none is changed. Without
    /// `dryRun` it adds a batch to the history.
    /// - Parameters:
    ///   - target: The entries, listed or by filter; a filter counts every stored entry.
    ///   - changes: Only recorded.
    ///   - dryRun: True for a preview.
    /// - Returns: `bulkPreview` for a preview when it is set; otherwise every entry as changed.
    /// - Throws: The error `failures` holds for this call.
    func applyBulkEdit(target: BulkEditTarget, changes: BulkEditChanges, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try record(dryRun ? "previewBulkEdit" : "applyBulkEdit")
        return with { state in
            state.bulkRequests.append((target, changes, dryRun))
            if let scripted = state.bulkPreview, dryRun { return scripted }
            let count: Int
            switch target {
            case .entries(let refs): count = refs.count
            case .filter: count = state.searchEntries.count
            }
            var batch: BulkEditBatch?
            if !dryRun {
                batch = BulkEditBatch(id: "batch\(state.bulkHistory.items.count + 1)", createdAt: .now, fields: [], entriesChanged: count,
                                      undone: false)
                state.bulkHistory = BulkEditHistory(items: [batch!] + state.bulkHistory.items, canUndo: true, canRedo: false)
            }
            return BulkEditResult(dryRun: dryRun, matched: count, changed: count, unchanged: 0, createdMerchants: [], items: [],
                                  problems: [], batch: batch, history: dryRun ? nil : state.bulkHistory)
        }
    }

    /// Records the request in `deleteRequests` and counts the entries; none is removed. Without
    /// `dryRun` it adds a batch to the history.
    /// - Parameters:
    ///   - target: The entries, listed or by filter; a filter counts every stored entry.
    ///   - dryRun: True for a preview.
    /// - Returns: The count, with a fixed amount and one refund to unlink.
    /// - Throws: The error `failures` holds for this call.
    func deleteEntries(target: BulkEditTarget, dryRun: Bool) async throws(APIError) -> BulkEditResult {
        try record(dryRun ? "previewDelete" : "deleteEntries")
        return with { state in
            state.deleteRequests.append((target, dryRun))
            let count: Int
            switch target {
            case .entries(let refs): count = refs.count
            case .filter: count = state.searchEntries.count
            }
            var batch: BulkEditBatch?
            if !dryRun {
                batch = BulkEditBatch(id: "batch\(state.bulkHistory.items.count + 1)", createdAt: .now, fields: [], entriesChanged: count,
                                      undone: false, isDelete: true)
                state.bulkHistory = BulkEditHistory(items: [batch!] + state.bulkHistory.items, canUndo: true, canRedo: false)
            }
            return BulkEditResult(dryRun: dryRun, matched: count, changed: count, unchanged: 0, createdMerchants: [], items: [],
                                  problems: [], batch: batch, history: dryRun ? nil : state.bulkHistory,
                                  deletion: BulkDeletion(expenseCount: count, expenseCents: 1_200, unlinkedRefunds: 1))
        }
    }

    /// Marks a batch as undone and records it in `bulkUndone`. No entry changes.
    /// - Parameter id: The batch.
    /// - Returns: One restored entry, with the changed history.
    /// - Throws: The error `failures` holds for this call.
    func undoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try record("undoBulkEdit")
        return with { state in
            state.bulkUndone.append(id)
            var items = state.bulkHistory.items
            if let index = items.firstIndex(where: { $0.id == id }) { items[index].undone = true }
            state.bulkHistory = BulkEditHistory(items: items, canUndo: items.contains { !$0.undone }, canRedo: true)
            return BulkEditUndoResult(restored: 1, skipped: 0, history: state.bulkHistory)
        }
    }

    /// Marks a batch as done again and records it in `bulkRedone`. No entry changes.
    /// - Parameter id: The batch.
    /// - Returns: One restored entry, with the changed history.
    /// - Throws: The error `failures` holds for this call.
    func redoBulkEdit(id: String) async throws(APIError) -> BulkEditUndoResult {
        try record("redoBulkEdit")
        return with { state in
            state.bulkRedone.append(id)
            var items = state.bulkHistory.items
            if let index = items.firstIndex(where: { $0.id == id }) { items[index].undone = false }
            state.bulkHistory = BulkEditHistory(items: items, canUndo: true, canRedo: false)
            return BulkEditUndoResult(restored: 1, skipped: 0, history: state.bulkHistory)
        }
    }
}
