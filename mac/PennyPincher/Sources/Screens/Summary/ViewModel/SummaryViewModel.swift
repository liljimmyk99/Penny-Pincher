import Foundation
import Observation
import SwiftUI

/// Summary (web/AGENTS.md "Summary"): the month's figures, income per source
/// with an entries sheet, spending by category as ranked bars or a donut
/// (selecting a category only highlights it), the unconfirmed banner, the
/// new-month offer and the new-account checklist.
@MainActor
@Observable
final class SummaryViewModel {
    static let categoriesCheckedKey = "welcome.categoriesChecked"
    static let welcomeHiddenKey = "welcome.hidden"

    let month: MonthSelection
    private(set) var phase: LoadPhase = .loading
    private(set) var summary: MonthlySummary?
    var chartMode: ChartMode = .bars
    /// The label shown in "Labelled spending"; nil is the first.
    var selectedLabelID: String?
    /// Opens Transactions filtered to a label (set by the window).
    @ObservationIgnored var openLabel: @MainActor (String) -> Void = { _ in }
    /// Which income figure the first tile and the source rows lead with:
    /// Settings › Preferences' "Default income view".
    var incomeView: Preferences.IncomeView { preferences?.preferences.incomeView ?? .net }
    /// True once the landing month came from the preferences (or there are none to wait for).
    private(set) var hasStarted = false
    /// Highlight only: selecting a category shows nothing extra.
    private(set) var highlightedCategoryID: String?
    var incomeDetail: IncomeDetail?
    /// The month's template actions: the new-month offer, apply, reset and Undo.
    @ObservationIgnored let templates: MonthTemplatesViewModel

    private(set) var errorMessage: String?
    private(set) var statusMessage: String?
    private(set) var isWorking = false
    private(set) var welcomeHidden: Bool
    private(set) var categoriesChecked: Bool

    /// Set by the window: another screen to show (Add entries, Categories, …).
    @ObservationIgnored var navigate: @MainActor (SidebarItem) -> Void = { _ in }
    /// Opens Settings › Categories & income (the welcome checklist's first step).
    @ObservationIgnored var openCategories: @MainActor () -> Void = {}
    /// Set by the window: Transactions narrowed to the unconfirmed entries.
    @ObservationIgnored var review: @MainActor () -> Void = {}

    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let today: @MainActor () -> String
    @ObservationIgnored private let preferences: PreferencesService?
    /// The month the window started on; the landing month replaces only that.
    @ObservationIgnored private let startMonth: String
    @ObservationIgnored private var starting: Task<Void, Never>?

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads the summary, entries and templates.
    ///   - month: The month shared with Add entries and Transactions.
    ///   - preferences: The saved preferences; nil uses the defaults without waiting.
    ///   - defaults: Remembers the welcome checklist on this Mac.
    ///   - today: Returns today as `YYYY-MM-DD`; tests fix it.
    init(api: LedgerAPI, month: MonthSelection, preferences: PreferencesService? = nil,
         defaults: UserDefaults = .standard, today: @escaping @MainActor () -> String = { CalendarDate.today() }) {
        self.api = api
        self.month = month
        self.preferences = preferences
        startMonth = month.month
        hasStarted = preferences == nil
        self.defaults = defaults
        self.today = today
        welcomeHidden = defaults.bool(forKey: Self.welcomeHiddenKey)
        categoriesChecked = defaults.bool(forKey: Self.categoriesCheckedKey)
        templates = MonthTemplatesViewModel(api: api, month: month)
        templates.onChange = { [weak self] in await self?.reload() }
    }

    // MARK: Loading

    /// Loads the landing month's figures, then its templates. A failure shows the failed state.
    func load() async {
        if summary == nil { phase = .loading }
        await start()
        do throws(APIError) {
            try await loadMonth()
            phase = .loaded
        } catch {
            phase = .failed(error.message)
            return
        }
        await templates.load()
    }

    /// Opens on the landing month (root §6.15): the current month, or the last
    /// viewed one when the preferences say so and the month is still the one the
    /// window started on. Once per window; later calls wait for the first.
    func start() async {
        if starting == nil {
            starting = Task { [weak self] in await self?.applyStartPreferences() }
        }
        await starting?.value
    }

    /// Loads the preferences and moves to the last viewed month when they ask for it. A failure
    /// keeps the current month.
    private func applyStartPreferences() async {
        defer { hasStarted = true }
        guard let preferences else { return }
        try? await preferences.load()
        guard preferences.isLoaded else { return }
        let prefs = preferences.preferences
        if prefs.landingMonth == .lastViewed, let last = prefs.lastViewedMonth, CalendarDate.isMonth(last),
           month.month == startMonth {
            month.month = last
        }
    }

    /// Loads the new month and closes what belonged to the old one. A failure keeps the old figures
    /// and shows an error.
    func monthChanged() async {
        highlightedCategoryID = nil
        incomeDetail = nil
        statusMessage = nil
        do throws(APIError) {
            try await loadMonth()
            errorMessage = nil
        } catch {
            errorMessage = error.message
        }
        await templates.monthChanged()
    }

    /// Loads the month's figures again after a change elsewhere.
    func reload() async {
        do throws(APIError) {
            try await loadMonth()
        } catch {
            errorMessage = error.message
        }
    }

    // MARK: Figures

    var isEmpty: Bool { summary?.isEmpty ?? true }

    var tiles: [SummaryTile] {
        guard let summary else { return [] }
        let muted = summary.isEmpty
        /// Greys a tile in an empty month.
        /// - Parameter color: The tile's own colour.
        /// - Returns: That colour, or secondary when the month is empty.
        func tint(_ color: Color) -> Color { muted ? .secondary : color }
        return [
            SummaryTile(id: "income", title: Self.incomeTileTitle(incomeView),
                        valueText: Money.format(Self.income(summary.combined, incomeView)), tint: tint(.income)),
            SummaryTile(id: "spent", title: "summary.tile.spent", valueText: Money.format(summary.totalCents),
                        tint: tint(.primary),
                        change: muted ? nil : Change(current: summary.totalCents, previous: summary.previousMonthTotalCents)),
            SummaryTile(id: "saved", title: "summary.tile.saved", valueText: Money.format(summary.savingCents),
                        tint: tint(.saving), detail: "summary.tile.savedDetail",
                        change: muted ? nil : Change(current: summary.savingCents, previous: summary.previousSavingCents,
                                                     isSaving: true)),
            SummaryTile(id: "left", title: "summary.tile.left", valueText: Money.format(summary.leftOverCents),
                        tint: muted ? .secondary : (summary.leftOverCents < 0 ? .red : .primary)),
        ]
    }

    // MARK: Income

    /// The chosen figure of an income total.
    /// - Parameters:
    ///   - totals: The income totals.
    ///   - view: Gross, taxable or net.
    /// - Returns: Integer cents.
    static func income(_ totals: IncomeTotals, _ view: Preferences.IncomeView) -> Int {
        switch view {
        case .gross: totals.grossCents
        case .taxable: totals.grossTaxableCents
        case .net: totals.netCents
        }
    }

    /// The income tile's title.
    /// - Parameter view: Gross, taxable or net.
    /// - Returns: The localized title.
    private static func incomeTileTitle(_ view: Preferences.IncomeView) -> LocalizedStringResource {
        switch view {
        case .gross: "summary.tile.gross"
        case .taxable: "summary.tile.taxable"
        case .net: "summary.tile.net"
        }
    }

    /// Sources that have entries this month, in the user's order.
    var incomeRows: [IncomeSourceRow] {
        (summary?.sources ?? []).filter { $0.totals.entryCount > 0 }.map { source in
            IncomeSourceRow(id: source.id, name: source.name, entryCount: source.totals.entryCount,
                            grossText: Money.format(source.totals.grossCents), netText: Money.format(source.totals.netCents),
                            valueText: Money.format(Self.income(source.totals, incomeView)),
                            taxRateText: Self.taxRate(source.totals))
        }
    }

    var combinedRow: IncomeSourceRow? {
        guard let summary, summary.combined.entryCount > 0 else { return nil }
        return IncomeSourceRow(id: "combined", name: String(localized: "summary.income.combined"),
                               entryCount: summary.combined.entryCount,
                               grossText: Money.format(summary.combined.grossCents),
                               netText: Money.format(summary.combined.netCents),
                               valueText: Money.format(Self.income(summary.combined, incomeView)),
                               taxRateText: Self.taxRate(summary.combined))
    }

    /// Opens the sheet with that source's entries for the month.
    /// - Parameter sourceID: The source; one that isn't in the month does nothing.
    func showIncome(_ sourceID: String) async {
        guard let summary, let source = summary.sources.first(where: { $0.id == sourceID }) else { return }
        let current = month.month
        do throws(APIError) {
            let entries = try await api.incomeEntries(month: current)
            guard current == month.month else { return }
            let mine = entries.filter { $0.incomeSourceID == sourceID }.sorted { $0.date > $1.date }
            incomeDetail = IncomeDetail(
                id: sourceID,
                title: source.name,
                rows: mine.map { Self.row($0, source: source.name) },
                total: Self.totalRow(String(localized: "summary.income.total \(source.name)"), source.totals),
                combined: Self.totalRow(String(localized: "summary.income.combined"), summary.combined))
            errorMessage = nil
        } catch {
            errorMessage = error.message
        }
    }

    /// Closes the income sheet.
    func closeIncome() {
        incomeDetail = nil
    }

    /// The tax rate of an income total.
    /// - Parameter totals: The income totals.
    /// - Returns: The rate as text, as `TaxRate.format` writes it.
    private static func taxRate(_ totals: IncomeTotals) -> String {
        TaxRate.format(grossTaxableCents: totals.grossTaxableCents, netCents: totals.netCents)
    }

    /// One entry's row in the income sheet.
    /// - Parameters:
    ///   - entry: The entry.
    ///   - source: Its source's name.
    /// - Returns: The row, with amounts as text.
    private static func row(_ entry: IncomeEntry, source: String) -> IncomeRow {
        IncomeRow(id: entry.id, date: entry.date, dateText: CalendarDate.shortDate(entry.date), source: source,
                  label: entry.note ?? "", grossText: Money.format(entry.grossCents),
                  taxableText: Money.format(entry.grossTaxableCents), netText: Money.format(entry.netCents),
                  taxRateText: TaxRate.format(grossTaxableCents: entry.grossTaxableCents, netCents: entry.netCents),
                  isUnconfirmed: !entry.confirmed)
    }

    /// A total's row in the income sheet, without a date.
    /// - Parameters:
    ///   - title: The row's title, also its id.
    ///   - totals: The totals to show.
    /// - Returns: The row, with amounts as text.
    private static func totalRow(_ title: String, _ totals: IncomeTotals) -> IncomeRow {
        IncomeRow(id: title, date: "", dateText: "", source: title, label: "",
                  grossText: Money.format(totals.grossCents), taxableText: Money.format(totals.grossTaxableCents),
                  netText: Money.format(totals.netCents), taxRateText: taxRate(totals), isUnconfirmed: false)
    }

    // MARK: Spending

    /// Categories with spending this month, largest first. A category that
    /// refunds netted to zero or below gets no bar.
    var rankedItems: [RankedBarItem] {
        guard let summary else { return [] }
        let net = summary.combined.netCents
        let compares = preferences?.preferences.compareLastMonth ?? true
        return summary.categories
            .filter { $0.totalCents > 0 }
            .sorted { $0.totalCents > $1.totalCents }
            .map { category in
                let change = Change(current: category.totalCents, previous: category.previousMonthTotalCents,
                                    isSaving: category.isSaving)
                let share = Percent.share(category.totalCents, of: net)
                return RankedBarItem(
                    id: category.id, name: category.name, valueCents: category.totalCents,
                    color: ChartPalette.color(isSaving: category.isSaving, hex: category.color, id: category.id),
                    isSaving: category.isSaving, amountText: Money.format(category.totalCents),
                    detailText: net > 0 ? String(localized: "summary.category.share \(share)") : nil,
                    change: compares ? change : nil,
                    accessibilityLabel: compares
                        ? String(localized: "summary.category.accessibility \(category.name) \(Money.format(category.totalCents)) \(share) \(change.words)")
                        : String(localized: "summary.category.accessibility.noChange \(category.name) \(Money.format(category.totalCents)) \(share)"))
            }
    }

    /// Each label's spending this month (§6.18), with its share of spending.
    var labelSpending: [LabelSpending] {
        guard let summary else { return [] }
        let compares = preferences?.preferences.compareLastMonth ?? true
        let categories = Dictionary(uniqueKeysWithValues: summary.categories.map { ($0.id, $0) })
        return summary.labels.map { label in
            LabelSpending(
                id: label.id, name: label.name, totalText: Money.format(label.totalCents),
                detailText: summary.totalCents > 0
                    ? String(localized: "labels.spending.share \(Percent.share(label.totalCents, of: summary.totalCents))")
                    : nil,
                change: compares ? Change(current: label.totalCents, previous: label.previousMonthTotalCents) : nil,
                categories: label.categories.map { total in
                    let category = categories[total.categoryID]
                    return LabelSpending.bar(total, name: category?.name ?? "", hex: category?.color,
                                             isSaving: category?.isSaving ?? false)
                })
        }
    }

    var spendingTotalText: String { Money.format(summary?.totalCents ?? 0) }

    /// Highlights a category, or stops when it already is.
    /// - Parameter id: The category.
    func toggleHighlight(_ id: String) {
        highlightedCategoryID = highlightedCategoryID == id ? nil : id
    }

    // MARK: Banner

    var unconfirmedCount: Int { summary?.unconfirmedCount ?? 0 }

    var showsBanner: Bool { unconfirmedCount > 0 || templates.offersRestore }

    var bannerText: String { templates.bannerText(unconfirmed: unconfirmedCount) }

    /// Opens Transactions narrowed to the unconfirmed entries.
    func reviewUnconfirmed() {
        review()
    }

    /// Confirms every entry in the month, then reloads its figures and template applies.
    func confirmAll() async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await api.confirmAll(month: month.month)
            try await loadMonth()
            await templates.refreshApplies()
            statusMessage = String(localized: "transactions.confirmedAll")
            errorMessage = nil
        } catch {
            errorMessage = error.message
        }
    }

    var noticeMessage: String? { errorMessage ?? templates.errorMessage ?? statusMessage ?? templates.statusMessage }
    var noticeIsError: Bool { errorMessage != nil || templates.errorMessage != nil }

    /// Clears this screen's and the templates' messages.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
        templates.dismissMessages()
    }

    // MARK: New month

    /// An empty month offers its template copy (web's `NewMonthOffer`).
    var showsNewMonthOffer: Bool { phase == .loaded && isEmpty && templates.canOffer }

    // MARK: Welcome checklist

    var isCurrentMonth: Bool { month.month == CalendarDate.month(of: today()) }

    var welcomeSteps: [WelcomeStep] {
        [
            WelcomeStep(kind: .categories, title: "summary.welcome.categories.title",
                        detail: "summary.welcome.categories.detail", isDone: categoriesChecked),
            WelcomeStep(kind: .template, title: "summary.welcome.template.title",
                        detail: "summary.welcome.template.detail", isDone: !templates.offerTemplates.isEmpty),
            WelcomeStep(kind: .entry, title: "summary.welcome.entry.title",
                        detail: "summary.welcome.entry.detail", isDone: !isEmpty),
        ]
    }

    /// Only on the current month while it is empty, until all three are done or it is hidden.
    var showsWelcome: Bool {
        phase == .loaded && isCurrentMonth && isEmpty && !welcomeHidden && welcomeSteps.contains { !$0.isDone }
    }

    var welcomeProgressText: String {
        String(localized: "summary.welcome.progress \(welcomeSteps.count { $0.isDone }) \(welcomeSteps.count)")
    }

    /// Hides the welcome checklist for good on this Mac.
    func hideWelcome() {
        welcomeHidden = true
        defaults.set(true, forKey: Self.welcomeHiddenKey)
    }

    /// Step 1 is remembered once the person has gone to look.
    /// Every step opens its screen.
    /// - Parameter kind: The step.
    func openWelcomeStep(_ kind: WelcomeStep.Kind) {
        switch kind {
        case .categories:
            categoriesChecked = true
            defaults.set(true, forKey: Self.categoriesCheckedKey)
            openCategories()
        case .template:
            navigate(.templates)
        case .entry:
            navigate(.addEntries)
        }
    }

    /// Opens Add entries.
    func addIncome() { navigate(.addEntries) }
    /// Opens Add entries.
    func addExpenses() { navigate(.addEntries) }

    // MARK: Private

    /// Reads the month's figures. Drops the answer if the month changed meanwhile.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    private func loadMonth() async throws(APIError) {
        let current = month.month
        let found = try await api.monthlySummary(month: current)
        guard current == month.month else { return }
        summary = found
    }
}
