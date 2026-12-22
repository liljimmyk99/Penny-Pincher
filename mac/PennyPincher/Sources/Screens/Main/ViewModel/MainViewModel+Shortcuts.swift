import Foundation

/// What the menu bar's shortcuts do (issue 419). Each reuses the action a button already runs.
extension MainViewModel {
    /// File ▸ New Income Entry (⇧⌘N).
    func newIncome() { openAddEntries(.income) }

    /// File ▸ New Refund (⌥⌘R).
    func newRefund() { openAddEntries(.refund) }

    /// Shows Add entries with the focus where the entry starts.
    /// - Parameter kind: What is being added.
    private func openAddEntries(_ kind: NewEntryKind) {
        guard canAddEntries else { return }
        selection = .addEntries
        workspace?.addEntries.requestFocus(kind)
    }

    /// Go ▸ a screen.
    /// - Parameter item: The screen.
    func go(to item: SidebarItem) {
        guard account != nil else { return }
        selection = item
    }

    var canJumpToCurrentMonth: Bool { canChangeMonth || canChangeYear }

    /// View ▸ Current Month (⌘T); on Yearly, the current year.
    func showCurrentMonth() {
        let today = CalendarDate.today()
        if canChangeYear {
            if let year = Int(today.prefix(4)) { workspace?.yearly.year = year }
        } else if canChangeMonth {
            workspace?.month.month = CalendarDate.month(of: today)
        }
    }

    var canChangeYear: Bool { account != nil && detailItem == .yearly }

    /// View ▸ Previous Year (⌥⌘[).
    func previousYear() {
        guard canChangeYear else { return }
        workspace?.yearly.previousYear()
    }

    /// View ▸ Next Year (⌥⌘]).
    func nextYear() {
        guard canChangeYear else { return }
        workspace?.yearly.nextYear()
    }

    /// View ▸ Monthly or Yearly (⌘Y).
    func toggleYearly() { go(to: detailItem == .yearly ? .summary : .yearly) }

    var canToggleChart: Bool { account != nil && detailItem == .summary }

    /// View ▸ Bars or Donut (⌘D).
    func toggleChart() {
        guard canToggleChart, let summary = workspace?.summary else { return }
        summary.chartMode = summary.chartMode == .bars ? .donut : .bars
    }

    /// The templates ⇧⌘T offers: those with something to copy.
    var applicableTemplates: [TemplateSummary] {
        workspace?.transactions.templates.templates.filter { $0.itemCount > 0 } ?? []
    }

    /// Edit ▸ Apply Template… (⇧⌘T): shows Transactions, then asks which template.
    func chooseTemplate() async {
        guard let workspace else { return }
        selection = .transactions
        if workspace.transactions.templates.templates.isEmpty { await workspace.transactions.load() }
        choosesTemplate = true
    }

    /// A template picked in that dialog: applied to the shown month, as from the toolbar.
    /// - Parameter id: The template.
    func applyTemplate(_ id: String) async {
        await workspace?.transactions.templates.apply(id)
    }

    /// The one entry selected on Transactions, expense or income; nil for none or several.
    private var selectedEntry: (id: String, isIncome: Bool)? {
        guard detailItem == .transactions, let transactions = workspace?.transactions else { return nil }
        let chosen = transactions.selection.map { (id: $0, isIncome: false) }
            + transactions.incomeSelection.map { (id: $0, isIncome: true) }
        return chosen.count == 1 ? chosen.first : nil
    }

    var hasSelectedEntry: Bool { selectedEntry != nil }

    /// Edit ▸ Delete Entry (⌘⌫): asks first, as the row's menu does.
    func deleteSelectedEntry() {
        guard let entry = selectedEntry, let transactions = workspace?.transactions else { return }
        if entry.isIncome {
            transactions.requestDeleteIncome(entry.id)
        } else {
            transactions.requestDeleteExpense(entry.id)
        }
    }

    /// Edit ▸ Confirm Entry (⌘↩): confirms the selected entry if it is unconfirmed.
    func confirmSelectedEntry() async {
        guard let entry = selectedEntry, let transactions = workspace?.transactions else { return }
        if entry.isIncome {
            if transactions.incomeEntries.contains(where: { $0.id == entry.id && !$0.confirmed }) {
                await transactions.confirmIncome(entry.id)
            }
        } else if transactions.expenses.contains(where: { $0.id == entry.id && !$0.confirmed }) {
            await transactions.confirmExpense(entry.id)
        }
    }
}
