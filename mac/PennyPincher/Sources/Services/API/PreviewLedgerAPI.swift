import Foundation
#if DEBUG
/// Fixed made-up data for SwiftUI previews only (never in a release build).
/// Writes answer as if they worked but change nothing.
struct PreviewLedgerAPI: LedgerAPI {
    var failing = false
    var month = "2026-10"
    /// No saved trends, for the empty Trends preview.
    var emptyTrends = false
    /// No merchants and no templates, for the Settings lists' empty states.
    var emptyLists = false

    var failure: APIError { APIError.network() }

    private var categoryList: [ExpenseCategory] {
        ["Saving", "Housing", "Utilities", "Food", "Transportation", "Entertainment", "Debt", "Other"]
            .enumerated().map { index, name in
                ExpenseCategory(id: "c\(index)", name: name, color: nil, isSaving: index == 0,
                                isProtected: name == "Other", sortOrder: index)
            }
    }

    private var sourceList: [IncomeSource] {
        [IncomeSource(id: "s0", name: "Employer", isProtected: false, hasEntries: true, sortOrder: 0),
         IncomeSource(id: "s1", name: "Side job", isProtected: false, hasEntries: false, sortOrder: 1),
         IncomeSource(id: "s2", name: "Other", isProtected: true, hasEntries: false, sortOrder: 2)]
    }

    /// Builds one of the month's made-up expenses or refunds. An unconfirmed one looks like a
    /// template copy.
    /// - Parameters:
    ///   - id: The expense's id.
    ///   - day: The two-digit day in `month`.
    ///   - cents: The amount in integer cents; negative for a refund.
    ///   - category: The category's id, "c0" to "c7".
    ///   - merchant: The merchant's name, also used for its id.
    ///   - note: The note, or nil.
    ///   - refunds: On a refund, the id of the expense it refunds.
    ///   - refundedTotal: On an expense, its linked refunds' total in cents, zero or negative.
    ///   - confirmed: False for a template copy nobody has looked at yet.
    /// - Returns: The expense.
    private func expense(_ id: String, _ day: String, _ cents: Int, _ category: String, _ merchant: String,
                         note: String? = nil, refunds: String? = nil, refundedTotal: Int = 0,
                         confirmed: Bool = true) -> Expense {
        Expense(id: id, date: "\(month)-\(day)", amountCents: cents, categoryID: category,
                merchant: Merchant(id: "m-\(merchant)", name: merchant), note: note, refundedExpenseID: refunds,
                refundedTotalCents: refundedTotal, lastRefundDate: refundedTotal == 0 ? nil : "\(month)-20",
                confirmed: confirmed, templateApplyID: confirmed ? nil : "apply")
    }

    private var expenseList: [Expense] {
        [expense("e1", "22", -2_500, "c3", "Corner Market", refunds: "e2"),
         expense("e5", "18", -1_200, "c5", "Cinema"),
         expense("e2", "14", 8_640, "c3", "Corner Market", note: "Weekly shop", refundedTotal: -2_500),
         expense("e3", "05", 40_000, "c0", "Brokerage", note: "Monthly transfer"),
         expense("e4", "01", 120_000, "c1", "Landlord", confirmed: false),
         expense("e6", "03", 6_450, "c2", "Power Co")]
    }

    /// One made-up label.
    /// - Returns: "Unnecessary".
    /// - Throws: A network `APIError` when `failing` is set.
    func labels() async throws(APIError) -> [SpendingLabel] {
        if failing { throw failure }
        return [SpendingLabel(id: "l1", name: "Unnecessary", expenseCount: 2)]
    }

    /// Answers as if the label was added.
    /// - Parameter name: The label's name.
    /// - Returns: The label.
    /// - Throws: Never; the protocol requires the declaration.
    func createLabel(name: String) async throws(APIError) -> SpendingLabel {
        SpendingLabel(id: "l2", name: name, expenseCount: 0)
    }

    /// Answers as if the label was renamed.
    /// - Parameters:
    ///   - id: The label.
    ///   - name: The new name.
    /// - Returns: The label.
    /// - Throws: Never; the protocol requires the declaration.
    func renameLabel(id: String, name: String) async throws(APIError) -> SpendingLabel {
        SpendingLabel(id: id, name: name, expenseCount: 0)
    }

    /// Does nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteLabel(id: String) async throws(APIError) {}

    /// Does nothing.
    /// - Parameters:
    ///   - expenseID: Ignored.
    ///   - labelIDs: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func setExpenseLabels(expenseID: String, labelIDs: [String]) async throws(APIError) {}

    /// The default categories.
    /// - Returns: The categories, with ids "c0" to "c7".
    /// - Throws: A network `APIError` when `failing` is set.
    func categories() async throws(APIError) -> [ExpenseCategory] {
        if failing { throw failure }
        return categoryList
    }

    /// Made-up counts and totals that grow with each category.
    /// - Parameter year: Ignored.
    /// - Returns: One item per category.
    /// - Throws: Never; the protocol requires the declaration.
    func categoryStats(year: Int) async throws(APIError) -> [CategoryStats] {
        categoryList.enumerated().map { index, category in
            CategoryStats(categoryID: category.id, entryCount: index * 7, totalCents: index * 52_310,
                          yearTotalCents: index * 41_020)
        }
    }

    /// Answers as if the category was added.
    /// - Parameter name: The new category's name.
    /// - Returns: The category, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createCategory(name: String) async throws(APIError) -> ExpenseCategory {
        ExpenseCategory(id: "new", name: name, color: nil, isSaving: false, isProtected: false, sortOrder: 99)
    }

    /// Answers as if the rename worked.
    /// - Parameters:
    ///   - id: The category; an unknown one gives the first.
    ///   - name: The new name.
    /// - Returns: The renamed category.
    /// - Throws: Never; the protocol requires the declaration.
    func renameCategory(id: String, name: String) async throws(APIError) -> ExpenseCategory {
        var category = categoryList.first { $0.id == id } ?? categoryList[0]
        category.name = name
        return category
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteCategory(id: String) async throws(APIError) {}

    /// Answers with the category, as if it was back.
    /// - Parameter id: The category; an unknown one gives the first.
    /// - Returns: The category.
    /// - Throws: Never; the protocol requires the declaration.
    func restoreCategory(id: String) async throws(APIError) -> ExpenseCategory {
        categoryList.first { $0.id == id } ?? categoryList[0]
    }

    /// Answers with the categories in the new order.
    /// - Parameter ids: The ids in the new order; unknown ones are left out.
    /// - Returns: The reordered categories.
    /// - Throws: Never; the protocol requires the declaration.
    func reorderCategories(ids: [String]) async throws(APIError) -> [ExpenseCategory] {
        ids.compactMap { id in categoryList.first { $0.id == id } }
    }

    /// Three made-up income sources.
    /// - Returns: The sources, with ids "s0" to "s2".
    /// - Throws: A network `APIError` when `failing` is set.
    func incomeSources() async throws(APIError) -> [IncomeSource] {
        if failing { throw failure }
        return sourceList
    }

    /// Made-up year totals: only the first source has entries.
    /// - Parameter year: Ignored.
    /// - Returns: One item per source.
    /// - Throws: Never; the protocol requires the declaration.
    func incomeSourceStats(year: Int) async throws(APIError) -> [IncomeSourceStats] {
        [IncomeSourceStats(incomeSourceID: "s0", entryCount: 20, yearGrossCents: 6_000_000,
                           yearGrossTaxableCents: 5_400_000, yearNetCents: 4_100_000),
         IncomeSourceStats(incomeSourceID: "s1", entryCount: 0, yearGrossCents: 0, yearGrossTaxableCents: 0,
                           yearNetCents: 0),
         IncomeSourceStats(incomeSourceID: "s2", entryCount: 0, yearGrossCents: 0, yearGrossTaxableCents: 0,
                           yearNetCents: 0)]
    }

    /// Answers as if the source was added.
    /// - Parameter name: The new source's name.
    /// - Returns: The source, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createIncomeSource(name: String) async throws(APIError) -> IncomeSource {
        IncomeSource(id: "new", name: name, isProtected: false, hasEntries: false, sortOrder: 99)
    }

    /// Answers as if the rename worked.
    /// - Parameters:
    ///   - id: The source; an unknown one gives the first.
    ///   - name: The new name.
    /// - Returns: The renamed source.
    /// - Throws: Never; the protocol requires the declaration.
    func renameIncomeSource(id: String, name: String) async throws(APIError) -> IncomeSource {
        var source = sourceList.first { $0.id == id } ?? sourceList[0]
        source.name = name
        return source
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteIncomeSource(id: String) async throws(APIError) {}

    /// Answers with the sources in the new order.
    /// - Parameter ids: The ids in the new order; unknown ones are left out.
    /// - Returns: The reordered sources.
    /// - Throws: Never; the protocol requires the declaration.
    func reorderIncomeSources(ids: [String]) async throws(APIError) -> [IncomeSource] {
        ids.compactMap { id in sourceList.first { $0.id == id } }
    }

    /// The made-up expenses' merchants, with counts and usual categories.
    /// - Parameter prefix: The start of the name, in any case.
    /// - Returns: The matches, sorted by name.
    /// - Throws: Never; the protocol requires the declaration.
    func merchants(prefix: String) async throws(APIError) -> [Merchant] {
        Set(expenseList.map(\.merchant)).filter { $0.name.lowercased().hasPrefix(prefix.lowercased()) }
            .sorted { $0.name < $1.name }
            .map { merchant in
                var merchant = merchant
                let used = expenseList.filter { $0.merchant.id == merchant.id }
                merchant.entryCount = used.count
                merchant.topCategoryID = used.first { !$0.isRefund }?.categoryID
                return merchant
            }
    }

    /// Every merchant in the made-up expenses.
    /// - Returns: The merchants, sorted by name.
    /// - Throws: A network `APIError` when `failing` is set.
    func allMerchants() async throws(APIError) -> [Merchant] {
        if failing { throw failure }
        return Set(expenseList.map(\.merchant)).sorted { $0.name < $1.name }
    }

    /// The made-up expenses. The query's dates are ignored.
    /// - Parameter query: Only its merchant and kind are used.
    /// - Returns: The matching expenses, always dated in `month`.
    /// - Throws: A network `APIError` when `failing` is set.
    func expenses(_ query: ExpenseQuery) async throws(APIError) -> [Expense] {
        if failing { throw failure }
        return expenseList.filter { expense in
            (query.merchantID.map { expense.merchant.id == $0 } ?? true)
                && (query.kind.map { ($0 == .refund) == expense.isRefund } ?? true)
        }
    }

    /// Finds one of the made-up expenses.
    /// - Parameter id: The expense's id.
    /// - Returns: The expense.
    /// - Throws: A network `APIError` when there is no such expense.
    func expense(id: String) async throws(APIError) -> Expense {
        guard let found = expenseList.first(where: { $0.id == id }) else { throw failure }
        return found
    }

    /// Answers as if the batch was saved.
    /// - Parameter drafts: The expenses to echo.
    /// - Returns: The expenses, with ids "new0", "new1" and so on.
    /// - Throws: Never; the protocol requires the declaration.
    func createExpenses(_ drafts: [ExpenseDraft]) async throws(APIError) -> [Expense] {
        drafts.enumerated().map { index, draft in
            Expense(id: "new\(index)", date: draft.date, amountCents: draft.amountCents, categoryID: draft.categoryID,
                    merchant: Merchant(id: "m", name: draft.merchantName), note: draft.note,
                    refundedExpenseID: draft.refundedExpenseID, refundedTotalCents: 0, lastRefundDate: nil,
                    confirmed: true, templateApplyID: nil)
        }
    }

    /// Answers with the expense as it was; the changes don't show.
    /// - Parameters:
    ///   - id: The expense's id.
    ///   - changes: Ignored.
    /// - Returns: The unchanged expense.
    /// - Throws: A network `APIError` when there is no such expense.
    func updateExpense(id: String, _ changes: ExpenseChanges) async throws(APIError) -> Expense {
        try await expense(id: id)
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteExpense(id: String) async throws(APIError) {}

    /// Two made-up paychecks, one of them unconfirmed.
    /// - Parameter month: The `YYYY-MM` month to date them in.
    /// - Returns: The entries, newest first.
    /// - Throws: A network `APIError` when `failing` is set.
    func incomeEntries(month: String) async throws(APIError) -> [IncomeEntry] {
        if failing { throw failure }
        return [IncomeEntry(id: "i1", date: "\(month)-15", incomeSourceID: "s0", grossCents: 300_000,
                            grossTaxableCents: 270_000, netCents: 205_000, note: "Paycheck", confirmed: true,
                            templateApplyID: nil),
                IncomeEntry(id: "i2", date: "\(month)-01", incomeSourceID: "s0", grossCents: 300_000,
                            grossTaxableCents: 270_000, netCents: 205_000, note: "Paycheck", confirmed: false,
                            templateApplyID: "apply")]
    }

    /// Answers as if the entry was saved.
    /// - Parameter draft: The entry to echo.
    /// - Returns: The entry, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createIncomeEntry(_ draft: IncomeEntryDraft) async throws(APIError) -> IncomeEntry {
        IncomeEntry(id: "new", date: draft.date, incomeSourceID: draft.incomeSourceID, grossCents: draft.grossCents,
                    grossTaxableCents: draft.grossTaxableCents, netCents: draft.netCents, note: draft.note,
                    confirmed: true, templateApplyID: nil)
    }

    /// Answers with the first made-up paycheck; the changes don't show.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - changes: Ignored.
    /// - Returns: The unchanged entry.
    /// - Throws: A network `APIError` when `failing` is set.
    func updateIncomeEntry(id: String, _ changes: IncomeEntryChanges) async throws(APIError) -> IncomeEntry {
        try await incomeEntries(month: month)[0]
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteIncomeEntry(id: String) async throws(APIError) {}

    /// Accepts the confirmation and changes nothing.
    /// - Parameter month: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func confirmAll(month: String) async throws(APIError) {}

    // MARK: Templates

    private var templateList: [Template] {
        [Template(
            id: "t0", name: "Typical month",
            expenseItems: [
                TemplateExpenseItem(id: "ti0", categoryID: "c1", merchant: Merchant(id: "m-Landlord", name: "Landlord"),
                                    dayOfMonth: 1, amountCents: 120_000, note: nil, sortOrder: 0),
                TemplateExpenseItem(id: "ti1", categoryID: "c2", merchant: Merchant(id: "m-Power Co", name: "Power Co"),
                                    dayOfMonth: 3, amountCents: 6_450, note: nil, sortOrder: 1),
                TemplateExpenseItem(id: "ti2", categoryID: "c0", merchant: Merchant(id: "m-Brokerage", name: "Brokerage"),
                                    dayOfMonth: 5, amountCents: 40_000, note: "Monthly transfer", sortOrder: 2),
                TemplateExpenseItem(id: "ti3", categoryID: "c5", merchant: Merchant(id: "m-Streaming", name: "Streaming"),
                                    dayOfMonth: 31, amountCents: 1_599, note: nil, sortOrder: 3),
            ],
            incomeItems: [
                TemplateIncomeItem(id: "tn0", incomeSourceID: "s0", dayOfMonth: 15, grossCents: 300_000,
                                   grossTaxableCents: 270_000, netCents: 205_000, note: "Paycheck", sortOrder: 0),
            ]),
         Template(id: "t1", name: "Lean month", expenseItems: [], incomeItems: [])]
    }

    /// Two made-up templates, the first one the default, or none when `emptyLists` is set.
    /// - Returns: The templates, without items.
    /// - Throws: A network `APIError` when `failing` is set.
    func templates() async throws(APIError) -> [TemplateSummary] {
        if failing { throw failure }
        if emptyLists { return [] }
        return templateList.enumerated().map { index, template in
            TemplateSummary(id: template.id, name: template.name, expenseItemCount: template.expenseItems.count,
                            incomeItemCount: template.incomeItems.count, isDefault: index == 0,
                            updatedAt: Date(timeIntervalSince1970: 1_791_000_000 - Double(index) * 864_000))
        }
    }

    /// Finds one of the made-up templates.
    /// - Parameter id: The template's id, "t0" or "t1".
    /// - Returns: The template with its items.
    /// - Throws: A network `APIError` when there is no such template.
    func template(id: String) async throws(APIError) -> Template {
        guard let found = templateList.first(where: { $0.id == id }) else { throw failure }
        return found
    }

    /// Answers as if the template was added.
    /// - Parameter name: The new template's name.
    /// - Returns: The empty template, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createTemplate(name: String) async throws(APIError) -> Template {
        Template(id: "new", name: name, expenseItems: [], incomeItems: [])
    }

    /// Answers as if the rename worked.
    /// - Parameters:
    ///   - id: The template; an unknown one gives the first.
    ///   - name: The new name.
    /// - Returns: The renamed template.
    /// - Throws: Never; the protocol requires the declaration.
    func renameTemplate(id: String, name: String) async throws(APIError) -> Template {
        var template = templateList.first { $0.id == id } ?? templateList[0]
        template.name = name
        return template
    }

    /// Answers as if the copy was made. It keeps the original's id.
    /// - Parameter id: The template; an unknown one gives the first.
    /// - Returns: The template with " copy" after its name.
    /// - Throws: Never; the protocol requires the declaration.
    func duplicateTemplate(id: String) async throws(APIError) -> Template {
        var template = templateList.first { $0.id == id } ?? templateList[0]
        template.name += " copy"
        return template
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteTemplate(id: String) async throws(APIError) {}

    /// Answers as if the item was added.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - draft: The item to echo.
    /// - Returns: The item, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createExpenseItem(templateID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        TemplateExpenseItem(id: "new", categoryID: draft.categoryID, merchant: Merchant(id: "m", name: draft.merchantName),
                            dayOfMonth: draft.dayOfMonth, amountCents: draft.amountCents, note: draft.note, sortOrder: 99)
    }

    /// Answers as if the item was changed.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - itemID: Echoed in the answer.
    ///   - draft: The item's new values.
    /// - Returns: The changed item.
    /// - Throws: Never; the protocol requires the declaration.
    func updateExpenseItem(templateID: String, itemID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        TemplateExpenseItem(id: itemID, categoryID: draft.categoryID, merchant: Merchant(id: "m", name: draft.merchantName),
                            dayOfMonth: draft.dayOfMonth, amountCents: draft.amountCents, note: draft.note, sortOrder: 0)
    }

    /// Accepts the delete and changes nothing.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - itemID: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteExpenseItem(templateID: String, itemID: String) async throws(APIError) {}

    /// Answers as if the item was added.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - draft: The item to echo.
    /// - Returns: The item, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createIncomeItem(templateID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        TemplateIncomeItem(id: "new", incomeSourceID: draft.incomeSourceID, dayOfMonth: draft.dayOfMonth,
                           grossCents: draft.grossCents, grossTaxableCents: draft.grossTaxableCents,
                           netCents: draft.netCents, note: draft.note, sortOrder: 99)
    }

    /// Answers as if the item was changed.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - itemID: Echoed in the answer.
    ///   - draft: The item's new values.
    /// - Returns: The changed item.
    /// - Throws: Never; the protocol requires the declaration.
    func updateIncomeItem(templateID: String, itemID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        TemplateIncomeItem(id: itemID, incomeSourceID: draft.incomeSourceID, dayOfMonth: draft.dayOfMonth,
                           grossCents: draft.grossCents, grossTaxableCents: draft.grossTaxableCents,
                           netCents: draft.netCents, note: draft.note, sortOrder: 0)
    }

    /// Accepts the delete and changes nothing.
    /// - Parameters:
    ///   - templateID: Ignored.
    ///   - itemID: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func deleteIncomeItem(templateID: String, itemID: String) async throws(APIError) {}

    /// Answers as if five items were copied into an empty month.
    /// - Parameters:
    ///   - month: Echoed in the answer.
    ///   - templateID: Echoed in the answer.
    ///   - mode: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func applyTemplate(month: String, templateID: String, mode: ApplyMode) async throws(APIError) -> TemplateApplyResult {
        TemplateApplyResult(apply: TemplateApply(id: "apply", templateID: templateID, templateName: "Typical month",
                                                 month: month, createdExpenseCount: 4, createdIncomeEntryCount: 1,
                                                 unconfirmedCount: 5),
                            removedExpenseCount: 0, removedIncomeEntryCount: 0)
    }

    /// One made-up apply with two unconfirmed copies, so Undo shows.
    /// - Parameter month: The `YYYY-MM` month to put it in.
    /// - Returns: The apply.
    /// - Throws: Never; the protocol requires the declaration.
    func templateApplies(month: String) async throws(APIError) -> [TemplateApply] {
        [TemplateApply(id: "apply", templateID: "t0", templateName: "Typical month", month: month,
                       createdExpenseCount: 1, createdIncomeEntryCount: 1, unconfirmedCount: 2)]
    }

    /// Answers as if two copies were removed.
    /// - Parameter id: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func undoTemplateApply(id: String) async throws(APIError) -> TemplateUndoResult {
        TemplateUndoResult(removedExpenseCount: 1, removedIncomeEntryCount: 1)
    }

    // MARK: Summaries

    /// A made-up month with income, spending in six categories and unconfirmed entries.
    /// - Parameter month: Echoed in the answer.
    /// - Returns: The summary.
    /// - Throws: A network `APIError` when `failing` is set.
    func monthlySummary(month: String) async throws(APIError) -> MonthlySummary {
        if failing { throw failure }
        /// Builds one category's line from the default categories.
        /// - Parameters:
        ///   - index: The category's place in the list.
        ///   - total: This month's total in integer cents.
        ///   - previous: Last month's total in integer cents.
        ///   - count: How many expenses it has.
        /// - Returns: The line, without refunds.
        func category(_ index: Int, _ total: Int, _ previous: Int, _ count: Int) -> MonthlySummary.Category {
            let source = categoryList[index]
            return MonthlySummary.Category(id: source.id, name: source.name, color: nil, isSaving: source.isSaving,
                                           isProtected: source.isProtected, totalCents: total, expenseCount: count,
                                           refundCount: 0, previousMonthTotalCents: previous)
        }
        let employer = IncomeTotals(grossCents: 600_000, grossTaxableCents: 540_000, netCents: 410_000, entryCount: 2)
        return MonthlySummary(
            month: month,
            sources: [MonthlySummary.Source(id: "s0", name: "Employer", isProtected: false, totals: employer),
                      MonthlySummary.Source(id: "s1", name: "Side job", isProtected: false, totals: .zero),
                      MonthlySummary.Source(id: "s2", name: "Other", isProtected: true, totals: .zero)],
            combined: employer,
            categories: [category(0, 80_000, 60_000, 2), category(1, 120_000, 120_000, 1), category(2, 14_000, 12_500, 2),
                         category(3, 52_000, 61_000, 9), category(4, 18_000, 18_000, 3), category(5, 12_000, 4_000, 2),
                         category(6, 0, 0, 0), category(7, 0, 0, 0)],
            totalCents: 296_000, savingCents: 80_000, previousMonthTotalCents: 275_500, leftOverCents: 114_000,
            unconfirmedExpenseCount: 1, unconfirmedIncomeCount: 1,
            applies: [TemplateApply(id: "apply", templateID: "t0", templateName: "Typical month", month: month,
                                    createdExpenseCount: 1, createdIncomeEntryCount: 1, unconfirmedCount: 2)],
            isEmpty: false)
    }

    /// A made-up year with entries from January to October.
    /// - Parameter year: The year to date the months in.
    /// - Returns: The summary.
    /// - Throws: A network `APIError` when `failing` is set.
    func yearlySummary(year: Int) async throws(APIError) -> YearlySummary {
        if failing { throw failure }
        let months = (1...12).map { index -> YearlySummary.Month in
            let has = index <= 10
            let net = has ? 410_000 + index * 3_000 : 0
            let spent = has ? 280_000 + (index % 4) * 20_000 : 0
            return YearlySummary.Month(month: "\(year)-\(index < 10 ? "0" : "")\(index)", grossCents: has ? 600_000 : 0,
                                       grossTaxableCents: has ? 540_000 : 0, netCents: net, spentCents: spent,
                                       savingCents: has ? 60_000 : 0, leftOverCents: net - spent, hasEntries: has)
        }
        /// Builds one category's line from the default categories.
        /// - Parameters:
        ///   - index: The category's place in the list.
        ///   - total: The year's total in integer cents.
        /// - Returns: The line, with its average over the ten months that have entries.
        func category(_ index: Int, _ total: Int) -> YearlySummary.Category {
            let source = categoryList[index]
            return YearlySummary.Category(id: source.id, name: source.name, color: nil, isSaving: source.isSaving,
                                          isProtected: source.isProtected, totalCents: total, monthlyAverageCents: total / 10)
        }
        return YearlySummary(
            year: year, months: months,
            categories: [category(0, 600_000), category(1, 1_200_000), category(2, 140_000), category(3, 520_000),
                         category(4, 180_000), category(5, 120_000), category(6, 0), category(7, 30_000)],
            totals: .init(grossCents: 6_000_000, grossTaxableCents: 5_400_000,
                          netCents: months.reduce(0) { $0 + $1.netCents }, spentCents: months.reduce(0) { $0 + $1.spentCents },
                          savingCents: 600_000, leftOverCents: months.reduce(0) { $0 + $1.leftOverCents }),
            averageMonthCount: 10)
    }

    // MARK: Trends

    private var trendList: [SavedTrend] {
        [SavedTrend(id: "tr0", name: "Corner Market runs", matchType: .merchant, merchantID: "m-Corner Market",
                    categoryID: nil, matchText: nil, measure: .amount, sortOrder: 0),
         SavedTrend(id: "tr1", name: "Eating out", matchType: .category, merchantID: nil, categoryID: "c3",
                    matchText: nil, measure: .count, sortOrder: 1),
         SavedTrend(id: "tr2", name: "Weekly shops", matchType: .note, merchantID: nil, categoryID: nil,
                    matchText: "weekly", measure: .amount, sortOrder: 2),
         SavedTrend(id: "tr3", name: "Corner Market by category", matchType: .merchant,
                    merchantID: "m-Corner Market", splitByCategory: true, measure: .amount, sortOrder: 3),
         SavedTrend(id: "tr4", name: "Corner Market fuel", matchType: .merchant, merchantID: "m-Corner Market",
                    categoryID: "c4", range: .last6, measure: .amount, sortOrder: 4),
         SavedTrend(id: "tr5", name: "Weekly since spring", matchType: .note, matchText: "weekly", range: .since,
                    sinceDate: "2026-03-01", measure: .count, sortOrder: 5)]
    }

    /// Six made-up trends, one for each kind of definition, or none when `emptyTrends` is set.
    /// - Returns: The trends, with ids "tr0" to "tr5".
    /// - Throws: A network `APIError` when `failing` is set.
    func savedTrends() async throws(APIError) -> [SavedTrend] {
        if failing { throw failure }
        return emptyTrends ? [] : trendList
    }

    /// Answers as if the trend was saved.
    /// - Parameter draft: The definition to echo.
    /// - Returns: The trend, with id "new".
    /// - Throws: Never; the protocol requires the declaration.
    func createSavedTrend(_ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        SavedTrend(id: "new", name: draft.name, matchType: draft.matchType, merchantID: draft.merchantID,
                   categoryID: draft.categoryID, matchText: draft.matchText, splitByCategory: draft.splitByCategory,
                   range: draft.range, sinceDate: draft.sinceDate, measure: draft.measure, sortOrder: 99)
    }

    /// Answers as if the trend was changed.
    /// - Parameters:
    ///   - id: The trend; its place in the list is kept.
    ///   - draft: The new definition.
    /// - Returns: The changed trend.
    /// - Throws: A network `APIError` when `failing` is set.
    func updateSavedTrend(id: String, _ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        if failing { throw failure }
        return SavedTrend(id: id, name: draft.name, matchType: draft.matchType, merchantID: draft.merchantID,
                          categoryID: draft.categoryID, matchText: draft.matchText, splitByCategory: draft.splitByCategory,
                          range: draft.range, sinceDate: draft.sinceDate, measure: draft.measure,
                          sortOrder: trendList.first { $0.id == id }?.sortOrder ?? 99)
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: A network `APIError` when `failing` is set.
    func deleteSavedTrend(id: String) async throws(APIError) {
        if failing { throw failure }
    }

    /// Makes up a month-by-month chart that is steady for each filter. The first two months are
    /// empty.
    /// - Parameter query: Its dates set the months, and its filter varies the figures.
    /// - Returns: The chart, split into three categories when asked.
    /// - Throws: A network `APIError` when `failing` is set.
    func customTrend(_ query: CustomTrendQuery) async throws(APIError) -> CustomTrend {
        if failing { throw failure }
        let first = CalendarDate.month(of: query.from)
        let seed = (query.merchantID ?? query.categoryID ?? query.text ?? "").count
        var buckets: [TrendBucket] = []
        var period = first
        while period <= CalendarDate.month(of: query.to) {
            let offset = buckets.count
            let count = offset < 2 ? 0 : (offset * 3 + seed) % 7 + 1
            buckets.append(TrendBucket(period: period, totalCents: count * (2_150 + seed * 40), count: count))
            period = CalendarDate.shiftMonth(period, by: 1)
        }
        let lastDate = "\(month)-12"
        guard query.splitByCategory else { return CustomTrend(buckets: buckets, lastDate: lastDate) }
        // Food gets about two thirds of each month, Transportation the rest, Saving a little.
        let shares: [(String, Int)] = [("c3", 60), ("c4", 30), ("c0", 10)]
        let series = shares.map { category, percent in
            let split = buckets.map { TrendBucket(period: $0.period, totalCents: $0.totalCents * percent / 100,
                                                  count: $0.count * percent / 100) }
            return CustomTrend.Series(categoryID: category, totalCents: split.reduce(0) { $0 + $1.totalCents },
                                      count: split.reduce(0) { $0 + $1.count }, buckets: split)
        }
        return CustomTrend(buckets: buckets, series: series, lastDate: lastDate)
    }

    /// Makes up two years of monthly totals for each default category.
    /// - Parameter year: Echoed in the answer.
    /// - Returns: The totals, with all spending as their sum.
    /// - Throws: A network `APIError` when `failing` is set.
    func categoryTrends(year: Int, labelID: String?) async throws(APIError) -> CategoryTrends {
        if failing { throw failure }
        let series = categoryList.enumerated().map { index, category in
            let base = [40_000, 120_000, 13_000, 52_000, 18_000, 9_000, 0, 3_000][index]
            /// Varies the category's usual amount from month to month.
            /// - Parameter shift: Offsets the pattern, so the two years differ.
            /// - Returns: Twelve monthly totals in integer cents.
            func values(_ shift: Int) -> [Int] {
                (0..<12).map { month in base == 0 ? 0 : base + ((month + shift + index) % 5 - 2) * base / 10 }
            }
            return CategoryTrends.Series(categoryID: category.id, name: category.name, color: nil,
                                         isSaving: category.isSaving, thisYearCents: values(1), lastYearCents: values(3))
        }
        /// Adds up one year over every category.
        /// - Parameter path: This year's or last year's totals.
        /// - Returns: Twelve monthly totals in integer cents.
        func total(_ path: KeyPath<CategoryTrends.Series, [Int]>) -> [Int] {
            (0..<12).map { month in series.reduce(0) { $0 + $1[keyPath: path][month] } }
        }
        return CategoryTrends(
            year: year,
            allSpending: CategoryTrends.Series(categoryID: nil, name: "All spending", color: nil, isSaving: false,
                                               thisYearCents: total(\.thisYearCents), lastYearCents: total(\.lastYearCents)),
            categories: series)
    }

    // MARK: Export

    /// Answers with an empty file.
    /// - Parameter format: Decides the file's name.
    /// - Returns: The file.
    /// - Throws: A network `APIError` when `failing` is set.
    func exportData(format: ExportFormat) async throws(APIError) -> ExportFile {
        if failing { throw failure }
        return ExportFile(data: Data(), fileName: format.fallbackFileName)
    }

    // MARK: Import

    /// Answers with an empty workbook.
    /// - Returns: The file.
    /// - Throws: A network `APIError` when `failing` is set.
    func downloadImportTemplate() async throws(APIError) -> ImportFile {
        if failing { throw failure }
        return ImportFile(data: Data(), fileName: "penny-pincher-import.xlsx")
    }

    /// Answers with the made-up import in review, whatever is sent.
    /// - Parameters:
    ///   - fileName: Ignored.
    ///   - data: Ignored.
    /// - Returns: The import.
    /// - Throws: A network `APIError` when `failing` is set.
    func uploadImport(fileName: String, data: Data) async throws(APIError) -> ImportDetail {
        if failing { throw failure }
        return PreviewImports.review
    }

    /// One made-up finished import.
    /// - Parameter status: Ignored.
    /// - Returns: The history.
    /// - Throws: A network `APIError` when `failing` is set.
    func listImports(status: ImportStatus?) async throws(APIError) -> [ImportSummary] {
        if failing { throw failure }
        return PreviewImports.history
    }

    /// Answers with the made-up import in review.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: Never; the protocol requires the declaration.
    func getImport(id: String) async throws(APIError) -> ImportDetail { PreviewImports.review }
    /// Accepts the discard and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: Never; the protocol requires the declaration.
    func discardImport(id: String) async throws(APIError) {}
    /// Answers with an empty workbook.
    /// - Parameter id: Ignored.
    /// - Returns: The file.
    /// - Throws: Never; the protocol requires the declaration.
    func downloadImportProblems(id: String) async throws(APIError) -> ImportFile {
        ImportFile(data: Data(), fileName: "problems.xlsx")
    }
    /// Answers with the made-up running import.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: Never; the protocol requires the declaration.
    func startImport(id: String) async throws(APIError) -> ImportDetail { PreviewImports.running }
    /// Answers with the made-up import still in review.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: Never; the protocol requires the declaration.
    func cancelImport(id: String) async throws(APIError) -> ImportDetail { PreviewImports.review }
    /// Answers with the made-up import still in review.
    /// - Parameter id: Ignored.
    /// - Returns: The import.
    /// - Throws: Never; the protocol requires the declaration.
    func undoImport(id: String) async throws(APIError) -> ImportDetail { PreviewImports.review }

    /// Answers with the three made-up rows as the only page.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - filter: Ignored.
    ///   - page: Ignored.
    ///   - pageSize: Echoed in the answer.
    /// - Returns: The page.
    /// - Throws: A network `APIError` when `failing` is set.
    func listImportRows(id: String, filter: ImportRowFilter, page: Int, pageSize: Int) async throws(APIError) -> ImportRowPage {
        if failing { throw failure }
        return ImportRowPage(items: PreviewImports.rows, page: 1, pageSize: pageSize, total: PreviewImports.rows.count)
    }
    /// Answers as if one row changed.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: Ignored.
    ///   - changes: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func editImportRows(id: String, target: ImportRowTarget, changes: ImportRowChanges) async throws(APIError) -> ImportEditResult {
        PreviewImports.result
    }
    /// Answers as if one row was skipped.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func skipImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult { PreviewImports.result }
    /// Answers as if one row was restored.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func restoreImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult { PreviewImports.result }
    /// Answers as if one row was reverted.
    /// - Parameters:
    ///   - id: Ignored.
    ///   - target: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func revertImportRows(id: String, target: ImportRowTarget) async throws(APIError) -> ImportEditResult { PreviewImports.result }
    /// Answers with an empty edit history.
    /// - Parameter id: Ignored.
    /// - Returns: The history.
    /// - Throws: Never; the protocol requires the declaration.
    func listImportEdits(id: String) async throws(APIError) -> ImportEditHistory { .empty }
    /// Answers as if one row was put back.
    /// - Parameter id: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func undoImportEdit(id: String) async throws(APIError) -> ImportEditResult { PreviewImports.result }
    /// Answers as if one row was changed again.
    /// - Parameter id: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func redoImportEdit(id: String) async throws(APIError) -> ImportEditResult { PreviewImports.result }
}

/// Made-up imports for previews.
enum PreviewImports {
    static let summary = ImportSummary(
        id: "i1", fileName: "past-years.xlsx", status: .review, createdAt: Date(timeIntervalSince1970: 1_760_000_000),
        finishedAt: nil, firstMonth: "2022-01", lastMonth: "2024-12", rowsReady: 4_820, rowsWithProblems: 126,
        entriesImported: 0)

    static let review = ImportDetail(
        summary: summary, expenseRows: 4_300, incomeRows: 646,
        years: [ImportYear(year: 2022, months: 12, expenseRows: 1_400, incomeRows: 200, spentCents: 3_120_000, rowsWithProblems: 40),
                ImportYear(year: 2023, months: 12, expenseRows: 1_500, incomeRows: 220, spentCents: 3_410_000, rowsWithProblems: 50),
                ImportYear(year: 2024, months: 12, expenseRows: 1_300, incomeRows: 200, spentCents: 3_050_000, rowsWithProblems: 36)],
        monthsWithExistingEntries: [.init(month: "2024-12", existingEntries: 14, fileEntries: 60)],
        issues: [ImportIssue(sheet: .expenses, row: 4, column: "Category", code: "unknown_category", value: "Pets", message: "Unknown category"),
                 ImportIssue(sheet: .expenses, row: 9, column: "Category", code: "unknown_category", value: "Pets", message: "Unknown category"),
                 ImportIssue(sheet: .income, row: 3, column: "Date", code: "invalid_date", value: "31/02", message: "Invalid date")],
        issuesTruncated: false, progress: nil, failureReason: nil)

    static let rows: [ImportReviewRow] = [
        ImportReviewRow(sheet: .expenses, rowNumber: 2, status: .ready, edited: false, date: "2024-03-05", category: "Food",
                        merchant: "Corner Market", source: nil, amountCents: 4_250, grossCents: nil, grossTaxableCents: nil,
                        netCents: nil, note: nil, issues: [], merchantMatch: ImportMerchantMatch(kind: .exact, similar: []),
                        possibleDuplicate: false),
        ImportReviewRow(sheet: .expenses, rowNumber: 4, status: .problem, edited: false, date: "2024-03-09", category: "Pets",
                        merchant: "Corner Mrket", source: nil, amountCents: 1_999, grossCents: nil, grossTaxableCents: nil,
                        netCents: nil, note: "Treats",
                        issues: [ImportIssue(sheet: .expenses, row: 4, column: "Category", code: "unknown_category", value: "Pets",
                                             message: "Unknown category")],
                        merchantMatch: ImportMerchantMatch(kind: .similar, similar: ["Corner Market"]), possibleDuplicate: false),
        ImportReviewRow(sheet: .income, rowNumber: 3, status: .skipped, edited: true, date: "2024-03-31", category: nil,
                        merchant: nil, source: "Salary", amountCents: nil, grossCents: 500_000, grossTaxableCents: 480_000,
                        netCents: 380_000, note: nil, issues: [], merchantMatch: .new, possibleDuplicate: true),
    ]

    static var result: ImportEditResult {
        ImportEditResult(matched: 1, changed: 1, unchanged: 0, stillWithProblems: 0, history: .empty, summary: summary)
    }

    static var running: ImportDetail {
        var detail = review
        detail.summary.status = .running
        detail.progress = progress
        return detail
    }

    static let progress = ImportProgress(
        status: .running, rowsDone: 2_275, rowsTotal: 4_820, currentMonth: "2023-03", etaSeconds: 67,
        years: [.init(year: 2022, rowsDone: 1_600, rowsTotal: 1_600), .init(year: 2023, rowsDone: 675, rowsTotal: 1_720),
                .init(year: 2024, rowsDone: 0, rowsTotal: 1_500)])

    static var completed: ImportDetail {
        var detail = review
        detail.summary.status = .completed
        detail.summary.entriesImported = 4_820
        return detail
    }

    static var history: [ImportSummary] {
        var done = summary
        done.id = "i0"
        done.status = .completed
        done.entriesImported = 3_100
        return [done]
    }
}
#endif
