import Foundation

/// The signed-in person's screens, built once per account so another
/// person's data is never shown after a sign-in change. Add entries and
/// Transactions and Summary share the month.
@MainActor
final class Workspace {
    let accountID: String
    let month: MonthSelection
    /// Settings › Preferences and Layout, read by the main window and the Settings window.
    let preferences: PreferencesService
    let categories: CategoriesViewModel
    let addEntries: AddEntriesViewModel
    let transactions: TransactionsViewModel
    let search: SearchViewModel
    let templates: TemplatesViewModel
    let summary: SummaryViewModel
    let yearly: YearlyViewModel
    let trends: TrendsViewModel
    let importTracker: ImportTracker
    let importer: ImportViewModel

    init(
        accountID: String,
        api: LedgerAPI,
        importEvents: ImportEventSource = NoImportEvents(),
        notifier: FinishNotifier = .silent,
        today: String = CalendarDate.today(),
        defaults: UserDefaults = .standard
    ) {
        self.accountID = accountID
        month = MonthSelection(month: CalendarDate.month(of: today))
        preferences = PreferencesService(api: api)
        categories = CategoriesViewModel(api: api, today: today)
        addEntries = AddEntriesViewModel(api: api, month: month, today: { CalendarDate.today() })
        transactions = TransactionsViewModel(api: api, month: month)
        search = SearchViewModel(api: api)
        templates = TemplatesViewModel(api: api, month: month.month)
        summary = SummaryViewModel(api: api, month: month, preferences: preferences, defaults: defaults, today: { CalendarDate.today() })
        yearly = YearlyViewModel(api: api, today: today)
        trends = TrendsViewModel(api: api, defaults: defaults, today: { CalendarDate.today() })
        importTracker = ImportTracker(api: api, source: importEvents, notifier: notifier)
        importer = ImportViewModel(api: api, tracker: importTracker)
        // Entries appear as batches land, so what is on screen is stale once the import ends.
        search.onEntriesChanged = { [weak self] in self?.entriesChanged(includingSearch: false) }
        importTracker.onFinished = { [weak self] _ in self?.entriesChanged() }
    }

    /// Entries were added outside these screens (an import, the menu bar quick
    /// add): Summary and Transactions reload.
    func entriesChanged(includingSearch: Bool = true) {
        Task { [summary, transactions, search] in
            await summary.reload()
            await transactions.reload()
            if includingSearch && search.hasSearched { await search.runSearch(keepingLoaded: search.entries.count) }
        }
    }

    // MARK: Changes made in Settings

    /// A merchant renamed or merged: entry lists show the new names.
    func merchantsChanged() async {
        await transactions.reload()
    }

    /// A template renamed, made the default, deleted or restored.
    func templatesChanged() async {
        await templates.load()
        await summary.reload()
    }

    /// Delete all data or an undone import: every screen that shows entries reloads.
    func dataChanged() async {
        await summary.reload()
        await transactions.reload()
        await templates.load()
        await yearly.load()
        await importer.load()
        if search.hasSearched { await search.runSearch() }
    }
}
