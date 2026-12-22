import Foundation
import Observation

/// Transactions (web/AGENTS.md "Transactions" and "Refunds"): the month's
/// income and expenses, category and refund filters with search, unconfirmed
/// template copies, refund tags and originals, edit, delete and Link….
/// Totals are summed here from the lists, so edits refresh them.
@MainActor
@Observable
final class TransactionsViewModel {
    let month: MonthSelection
    private(set) var phase: LoadPhase = .loading
    private(set) var categories: [ExpenseCategory] = []
    private(set) var sources: [IncomeSource] = []
    private(set) var expenses: [Expense] = []
    private(set) var incomeEntries: [IncomeEntry] = []
    /// Originals of this month's refunds that are dated in other months.
    private(set) var originals: [String: Expense] = [:]

    var categoryFilter: String?
    var refundFilter: RefundFilter?
    /// Only expenses carrying this label.
    var labelFilter: String?
    private(set) var labels: [SpendingLabel] = []
    var search = ""
    var sortOrder: [KeyPathComparator<TransactionRow>] = [KeyPathComparator(\.date, order: .reverse)]
    var incomeSortOrder: [KeyPathComparator<IncomeRow>] = [KeyPathComparator(\.date, order: .reverse)]
    var selection: Set<String> = []
    var incomeSelection: Set<String> = []

    var expenseEditor: ExpenseEditorViewModel?
    var incomeEditor: IncomeEditorViewModel?
    var linker: LinkRefundViewModel?
    var pendingDelete: TransactionDelete?
    /// "Review": only the entries that still need a look.
    var showUnconfirmedOnly = false
    /// Carries a text filter on to Search, across every month (set by the window).
    @ObservationIgnored var openSearch: @MainActor (String) -> Void = { _ in }
    /// The month's template actions: the new-month offer, apply, reset and Undo.
    @ObservationIgnored let templates: MonthTemplatesViewModel

    private(set) var errorMessage: String?
    private(set) var statusMessage: String?
    private(set) var isWorking = false

    @ObservationIgnored private let api: LedgerAPI
    /// Selected once the month it is in has loaded ("Refund for …" in another month).
    @ObservationIgnored private var pendingSelection: String?

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads and changes the entries and templates.
    ///   - month: The month shared with Summary and Add entries.
    init(api: LedgerAPI, month: MonthSelection) {
        self.api = api
        self.month = month
        templates = MonthTemplatesViewModel(api: api, month: month)
        templates.onChange = { [weak self] in await self?.reload() }
    }

    // MARK: Loading

    /// Loads the pickers and the month's entries, then its templates. A failure shows the failed
    /// state.
    func load() async {
        if categories.isEmpty { phase = .loading }
        do throws(APIError) {
            categories = try await api.categories()
            sources = try await api.incomeSources()
            labels = try await api.labels()
            try await loadMonth()
            phase = .loaded
        } catch {
            phase = .failed(error.message)
            return
        }
        await templates.load()
    }

    /// Loads the new month and clears the selection, unless "Refund for …" is about to select an
    /// expense there. A failure keeps the old entries and shows an error.
    func monthChanged() async {
        if pendingSelection == nil {
            selection = []
        }
        incomeSelection = []
        do throws(APIError) {
            try await loadMonth()
            errorMessage = nil
        } catch {
            errorMessage = error.message
        }
        await templates.monthChanged()
    }

    /// Reloads the month after a change.
    func reload() async {
        do throws(APIError) {
            try await loadMonth()
        } catch {
            errorMessage = error.message
        }
    }

    var canEdit: Bool { phase == .loaded }

    // MARK: Expense rows

    var rows: [TransactionRow] {
        let rows = expenses
            .filter { expense in
                (categoryFilter.map { expense.categoryID == $0 } ?? true)
                    && (!showUnconfirmedOnly || !expense.confirmed)
                    && (refundFilter?.matches(expense) ?? true)
                    && (labelFilter.map { expense.labelIDs.contains($0) } ?? true)
                    && Self.matches(expense, search: search)
            }
            .map(row)
        return Self.sorted(rows, by: sortOrder, date: \.date, note: \.note)
    }

    /// Sorted by the table's column (§6.5): ties newest first, and empty notes always last, in either order.
    /// - Parameters:
    ///   - rows: The rows.
    ///   - order: The table's sort order.
    ///   - date: The row's date, `YYYY-MM-DD`.
    ///   - note: The row's note.
    /// - Returns: The sorted rows.
    static func sorted<Row>(_ rows: [Row], by order: [KeyPathComparator<Row>], date: any KeyPath<Row, String> & Sendable,
                            note: any KeyPath<Row, String> & Sendable) -> [Row] {
        let sorted = rows.sorted(using: order + [KeyPathComparator(date, order: .reverse)])
        guard order.first?.keyPath == note as AnyKeyPath else { return sorted }
        return sorted.filter { !$0[keyPath: note].isEmpty } + sorted.filter { $0[keyPath: note].isEmpty }
    }

    var isFiltered: Bool { categoryFilter != nil || refundFilter != nil || labelFilter != nil || showUnconfirmedOnly || !search.trimmed.isEmpty }

    /// The text to offer to Search when nothing in this month matches it.
    var searchAllMonthsText: String? {
        let query = search.trimmed
        return expenses.isEmpty || query.isEmpty || !rows.isEmpty ? nil : query
    }

    /// Opens Search with the filter text. Does nothing unless the text matches nothing in this
    /// month.
    func searchAllMonths() {
        guard let query = searchAllMonthsText else { return }
        openSearch(query)
    }

    /// True in a month with refunds: only then is the refund filter offered.
    var hasRefunds: Bool { expenses.contains(where: \.isRefund) }

    var emptyMessage: LocalizedStringResource {
        expenses.isEmpty ? "transactions.empty.month" : "transactions.empty.filtered"
    }

    /// Case-insensitive match on the merchant name or the note; an empty query matches everything.
    /// - Parameters:
    ///   - expense: The expense.
    ///   - search: The query as typed.
    /// - Returns: True when it matches.
    static func matches(_ expense: Expense, search: String) -> Bool {
        let query = search.trimmed
        guard !query.isEmpty else { return true }
        return expense.merchant.name.localizedCaseInsensitiveContains(query)
            || (expense.note ?? "").localizedCaseInsensitiveContains(query)
    }

    /// One expense's table row, with its category's name and refund tags.
    /// - Parameter expense: The expense.
    /// - Returns: The row, with amounts and dates as text.
    func row(_ expense: Expense) -> TransactionRow {
        let category = categories.first { $0.id == expense.categoryID }
        let original = expense.refundedExpenseID.flatMap(original)
        return TransactionRow(
            id: expense.id,
            date: expense.date,
            dateText: CalendarDate.shortDate(expense.date),
            merchant: expense.merchant.name,
            categoryName: category?.name ?? "",
            isSaving: category?.isSaving ?? false,
            note: expense.note ?? "",
            amountCents: expense.amountCents,
            amountText: Money.format(expense.amountCents),
            isRefund: expense.isRefund,
            isUnconfirmed: !expense.confirmed,
            tag: expense.isRefund ? Refunds.tag(expense, original: original) : nil,
            refundForID: original?.id,
            refundForText: original.map { String(localized: "refund.for \(Refunds.describe($0))") },
            originalStatus: Refunds.status(expense),
            labelIDs: expense.labelIDs,
            labelNames: labels.filter { expense.labelIDs.contains($0.id) }.map(\.name)
        )
    }

    /// Finds a refund's original, in this month or among those fetched from others.
    /// - Parameter id: The original's id.
    /// - Returns: The expense, or nil when it isn't loaded.
    private func original(_ id: String) -> Expense? {
        expenses.first { $0.id == id } ?? originals[id]
    }

    // MARK: Category chips and totals

    /// Categories with entries this month, in the user's order.
    var categoryChips: [CategoryChip] {
        var sums: [String: (total: Int, count: Int)] = [:]
        for expense in expenses {
            let current = sums[expense.categoryID] ?? (0, 0)
            sums[expense.categoryID] = (current.total + expense.amountCents, current.count + 1)
        }
        let spent = Refunds.totals(expenses).afterCents
        let largest = sums.values.map(\.total).max() ?? 0
        return categories.compactMap { category in
            guard let sum = sums[category.id] else { return nil }
            return CategoryChip(
                id: category.id,
                name: category.name,
                count: sum.count,
                totalCents: sum.total,
                totalText: Money.format(sum.total),
                shareText: Self.share(sum.total, of: spent),
                barFraction: sum.total > 0 && largest > 0 ? Double(sum.total) / Double(largest) : 0,
                isSaving: category.isSaving,
                isSelected: categoryFilter == category.id
            )
        }
    }

    /// "34%", or "—" when nothing was spent. Whole percent, rounded half up.
    /// - Parameters:
    ///   - part: Integer cents.
    ///   - total: Integer cents.
    /// - Returns: The text.
    static func share(_ part: Int, of total: Int) -> String {
        Percent.share(part, of: total)
    }

    /// Clicking a category here filters the list (Summary only highlights).
    /// - Parameter id: The category; the one already chosen shows all again.
    func toggleCategory(_ id: String) {
        categoryFilter = categoryFilter == id ? nil : id
    }

    /// Nil in a month without refunds: the tiles are hidden.
    var refundTiles: RefundTiles? {
        let totals = Refunds.totals(expenses)
        guard totals.refundCount > 0 else { return nil }
        return RefundTiles(
            refundsText: Money.format(totals.refundCents),
            refundsDetail: String(localized: "transactions.tile.refundsDetail \(totals.refundCount) \(totals.linkedCount)"),
            beforeText: Money.format(totals.beforeCents),
            afterText: Money.format(totals.afterCents)
        )
    }

    // MARK: Income

    var incomeRows: [IncomeRow] {
        let rows = incomeEntries.filter { !showUnconfirmedOnly || !$0.confirmed }.map { entry in
            IncomeRow(
                id: entry.id,
                date: entry.date,
                dateText: CalendarDate.shortDate(entry.date),
                source: sources.first { $0.id == entry.incomeSourceID }?.name ?? "",
                label: entry.note ?? "",
                grossText: Money.format(entry.grossCents),
                taxableText: Money.format(entry.grossTaxableCents),
                netText: Money.format(entry.netCents),
                grossCents: entry.grossCents,
                netCents: entry.netCents,
                taxRateText: TaxRate.format(grossTaxableCents: entry.grossTaxableCents, netCents: entry.netCents),
                isUnconfirmed: !entry.confirmed
            )
        }
        return Self.sorted(rows, by: incomeSortOrder, date: \.date, note: \.label)
    }

    /// The income table's total row.
    var incomeTotal: IncomeRow {
        let gross = incomeEntries.reduce(0) { $0 + $1.grossCents }
        let taxable = incomeEntries.reduce(0) { $0 + $1.grossTaxableCents }
        let net = incomeEntries.reduce(0) { $0 + $1.netCents }
        return IncomeRow(
            id: "total", date: "", dateText: "", source: String(localized: "transactions.income.total"), label: "",
            grossText: Money.format(gross), taxableText: Money.format(taxable), netText: Money.format(net),
            taxRateText: TaxRate.format(grossTaxableCents: taxable, netCents: net), isUnconfirmed: false
        )
    }

    // MARK: Unconfirmed

    var unconfirmedCount: Int {
        expenses.count { !$0.confirmed } + incomeEntries.count { !$0.confirmed }
    }

    var showsBanner: Bool { unconfirmedCount > 0 || templates.offersRestore }

    var bannerText: String { templates.bannerText(unconfirmed: unconfirmedCount) }

    /// Review narrows the lists to the unconfirmed entries; the same button shows all again.
    func toggleReview() {
        showUnconfirmedOnly.toggle()
    }

    /// Confirms every entry in the month.
    func confirmAll() async {
        await work { () async throws(APIError) in
            try await api.confirmAll(month: month.month)
            try await loadMonth()
            statusMessage = String(localized: "transactions.confirmedAll")
        }
    }

    /// Confirms one expense unchanged.
    /// - Parameter id: The expense.
    func confirmExpense(_ id: String) async {
        await work { () async throws(APIError) in
            _ = try await api.updateExpense(id: id, ExpenseChanges(confirmed: true))
            try await loadMonth()
        }
    }

    /// Confirms one income entry unchanged.
    /// - Parameter id: The entry.
    func confirmIncome(_ id: String) async {
        await work { () async throws(APIError) in
            _ = try await api.updateIncomeEntry(id: id, IncomeEntryChanges(confirmed: true))
            try await loadMonth()
        }
    }

    // MARK: Edit, delete, link

    /// Opens the editor for an expense.
    /// - Parameter id: The expense.
    func editExpense(_ id: String) {
        guard canEdit, let expense = expenses.first(where: { $0.id == id }) else { return }
        expenseEditor = ExpenseEditorViewModel(expense: expense, categories: categories, labels: labels,
                                               api: api) { [weak self] in
            await self?.reload()
            self?.statusMessage = String(localized: "transactions.saved")
        }
    }

    /// Replaces an expense's labels, without confirming it.
    /// - Parameters:
    ///   - id: The expense.
    ///   - labelIDs: Every label it should carry.
    func setLabels(_ id: String, _ labelIDs: [String]) async {
        await work { () async throws(APIError) in
            try await api.setExpenseLabels(expenseID: id, labelIDs: labelIDs)
            try await loadMonth()
        }
    }

    /// Opens the editor for an income entry.
    /// - Parameter id: The entry.
    func editIncome(_ id: String) {
        guard canEdit, let entry = incomeEntries.first(where: { $0.id == id }) else { return }
        incomeEditor = IncomeEditorViewModel(entry: entry, sources: sources, api: api) { [weak self] in
            await self?.reload()
            self?.statusMessage = String(localized: "transactions.saved")
        }
    }

    /// Opens the delete confirmation. It says so when refunds linked to the expense will stay.
    /// - Parameter id: The expense or refund.
    func requestDeleteExpense(_ id: String) {
        guard canEdit, let expense = expenses.first(where: { $0.id == id }) else { return }
        let title = expense.isRefund ? String(localized: "transactions.delete.refundTitle \(expense.merchant.name)")
            : String(localized: "transactions.delete.expenseTitle \(expense.merchant.name)")
        let message = expense.refundedTotalCents != 0 ? String(localized: "transactions.delete.keepsRefunds")
            : String(localized: "transactions.delete.cantUndo")
        pendingDelete = TransactionDelete(kind: .expense, entryID: id, title: title, message: message)
    }

    /// Opens the delete confirmation for an income entry.
    /// - Parameter id: The entry.
    func requestDeleteIncome(_ id: String) {
        guard canEdit, let entry = incomeEntries.first(where: { $0.id == id }) else { return }
        let source = sources.first { $0.id == entry.incomeSourceID }?.name ?? ""
        pendingDelete = TransactionDelete(kind: .income, entryID: id,
                                          title: String(localized: "transactions.delete.incomeTitle \(source)"),
                                          message: String(localized: "transactions.delete.cantUndo"))
    }

    /// Takes what the dialog showed: it clears the pending value as it closes, before a task runs this.
    /// - Parameter request: What the dialog asked about; nil uses `pendingDelete`.
    func confirmDelete(_ request: TransactionDelete? = nil) async {
        guard let request = request ?? pendingDelete else { return }
        pendingDelete = nil
        await work { () async throws(APIError) in
            switch request.kind {
            case .expense: try await api.deleteExpense(id: request.entryID)
            case .income: try await api.deleteIncomeEntry(id: request.entryID)
            }
            selection.remove(request.entryID)
            incomeSelection.remove(request.entryID)
            try await loadMonth()
            statusMessage = String(localized: "transactions.deleted")
        }
    }

    /// Opens the Link… sheet for a refund.
    /// - Parameter id: The refund; an ordinary expense does nothing.
    func linkRefund(_ id: String) {
        guard canEdit, let refund = expenses.first(where: { $0.id == id }), refund.isRefund else { return }
        linker = LinkRefundViewModel(refund: refund, api: api) { [weak self] in
            await self?.reload()
            self?.statusMessage = String(localized: "transactions.linked")
        }
    }

    /// "Refund for …": select the original, switching month when it is in another.
    /// Clears the filters so it shows.
    /// - Parameter refundID: The refund.
    func showOriginal(_ refundID: String) {
        guard let refund = expenses.first(where: { $0.id == refundID }),
              let originalID = refund.refundedExpenseID, let original = original(originalID) else { return }
        labelFilter = nil
        categoryFilter = nil
        refundFilter = nil
        search = ""
        let target = CalendarDate.month(of: original.date)
        if target == month.month {
            selection = [original.id]
        } else {
            pendingSelection = original.id
            month.month = target
        }
    }

    /// The newest error from this screen or the template actions, else the newest confirmation.
    var noticeMessage: String? { errorMessage ?? templates.errorMessage ?? statusMessage ?? templates.statusMessage }
    var noticeIsError: Bool { errorMessage != nil || templates.errorMessage != nil }

    /// Clears this screen's and the templates' messages.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
        templates.dismissMessages()
    }

    // MARK: Templates

    var isMonthEmpty: Bool { expenses.isEmpty && incomeEntries.isEmpty }

    /// An empty month offers its template copy (web's `NewMonthOffer`).
    var showsNewMonthOffer: Bool { phase == .loaded && isMonthEmpty && templates.canOffer }

    // MARK: Private

    /// Reads the month's entries and the originals its refunds point to in other months; one that
    /// can't be read is left out. Drops the answer if the month changed meanwhile. Applies a
    /// pending selection.
    /// - Throws: `APIError` when the entries can't be read.
    private func loadMonth() async throws(APIError) {
        let current = month.month
        let expenses = try await api.expenses(ExpenseQuery(month: current))
        let income = try await api.incomeEntries(month: current)
        guard current == month.month else { return }
        var originals: [String: Expense] = [:]
        let here = Set(expenses.map(\.id))
        for id in Set(expenses.compactMap(\.refundedExpenseID)) where !here.contains(id) {
            if let known = self.originals[id] {
                originals[id] = known
            } else {
                originals[id] = try? await api.expense(id: id)
            }
        }
        // The month may have changed again while the originals loaded.
        guard current == month.month else { return }
        self.expenses = expenses
        incomeEntries = income
        self.originals = originals
        if unconfirmedCount == 0 { showUnconfirmedOnly = false }
        if let pending = pendingSelection {
            pendingSelection = nil
            selection = here.contains(pending) ? [pending] : []
        }
        await templates.refreshApplies()
    }

    /// Runs one action at a time and shows its error. Does nothing while another is running.
    /// - Parameter action: The action.
    private func work(_ action: () async throws(APIError) -> Void) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await action()
            errorMessage = nil
        } catch {
            errorMessage = error.message
            statusMessage = nil
        }
    }
}
