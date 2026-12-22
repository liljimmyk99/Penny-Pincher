import Foundation
import Observation
import SwiftUI

/// Trends ▸ Custom trends (web/AGENTS.md "Trends"): the saved trends with
/// sparklines, and the selected one's Amount/Count toggle, figures and bars
/// per month over the trend's own range (#403). A split trend adds ranked bars
/// and a sparkline per category. Selecting a bar lists that month's matching
/// entries, with "Open in Transactions".
@MainActor
@Observable
final class CustomTrendsViewModel {
    /// The most months the API charts at once (1,200 buckets), which bounds "All time".
    nonisolated static let maxMonths = 1200

    private(set) var phase: LoadPhase = .loading
    private(set) var trends: [SavedTrend] = []
    private(set) var merchants: [Merchant] = []
    private(set) var categories: [ExpenseCategory] = []
    /// Each trend's months (and categories when split), by trend id, once loaded.
    private(set) var results: [String: CustomTrend] = [:]
    /// Why a trend's months couldn't load, by trend id.
    private(set) var bucketErrors: [String: String] = [:]
    /// Each trend's months of the current year, by trend id, for the year-to-date
    /// tile (fetched even when the trend's range starts later in the year).
    private(set) var yearBuckets: [String: [TrendBucket]] = [:]

    var selectedID: String? {
        didSet {
            guard selectedID != oldValue else { return }
            measure = selectedTrend?.measure ?? .amount
            highlightedCategoryID = nil
            clearMonth()
        }
    }

    /// Starts as the trend's own measure; the toggle changes only what is shown.
    var measure: TrendMeasure = .amount
    /// A split trend's category whose bar is highlighted (choosing a bar only highlights it).
    private(set) var highlightedCategoryID: String?
    /// The month whose bar is selected (`YYYY-MM`).
    private(set) var selectedMonth: String?
    private(set) var entries: [Expense] = []
    private(set) var entriesPhase: LoadPhase = .loaded
    var newTrend: NewTrendViewModel?
    /// The trend waiting for the delete confirmation.
    private(set) var deleteTarget: SavedTrend?
    /// Why the last delete failed.
    var actionError: String?

    /// Set by the window: show Transactions narrowed to a trend's month.
    @ObservationIgnored var openTransactions: @MainActor (TransactionsLink) -> Void = { _ in }
    @ObservationIgnored private let api: LedgerAPI
    @ObservationIgnored private let today: @MainActor () -> String

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads and changes the trends and reads their entries.
    ///   - today: Returns today as `YYYY-MM-DD`; tests fix it.
    init(api: LedgerAPI, today: @escaping @MainActor () -> String = { CalendarDate.today() }) {
        self.api = api
        self.today = today
    }

    // MARK: Loading

    /// Loads the saved trends and the pickers' lists, then each trend's months. A failure shows
    /// only on the first load.
    func load() async {
        let firstLoad = phase != .loaded
        if firstLoad { phase = .loading }
        do throws(APIError) {
            let found = try await api.savedTrends()
            categories = try await api.categories()
            merchants = try await api.allMerchants()
            trends = found
            if !found.contains(where: { $0.id == selectedID }) { selectedID = found.first?.id }
            phase = .loaded
        } catch {
            if firstLoad { phase = .failed(error.message) }
            return
        }
        for trend in trends {
            await loadBuckets(trend)
        }
    }

    /// The selected trend's months again, after they failed.
    func retrySelected() async {
        guard let trend = selectedTrend else { return }
        await loadBuckets(trend)
    }

    /// Loads one trend's months, and this year's for the year-to-date tile. A failure keeps months
    /// loaded before.
    /// - Parameter trend: The trend.
    private func loadBuckets(_ trend: SavedTrend) async {
        let range = Self.range(trend.range, sinceDate: trend.sinceDate, currentMonth: currentMonth)
        let year = String(currentMonth.prefix(4))
        let yearStart = "\(year)-01-01"
        do throws(APIError) {
            // Fetched from January too when the range starts later, so year to date is whole.
            let fetched = try await api.customTrend(trend.query(from: min(range.from, yearStart), to: range.to))
            var found = fetched
            if range.from > yearStart {
                // A since date mid-month can't be cut out of whole months, so that range is fetched on its own.
                found = range.from.hasSuffix("-01")
                    ? Self.cut(fetched, fromMonth: CalendarDate.month(of: range.from))
                    : try await api.customTrend(trend.query(from: range.from, to: range.to))
            }
            results[trend.id] = trend.range == .all ? Self.trimmed(found) : found
            yearBuckets[trend.id] = fetched.buckets.filter { $0.period.hasPrefix(year) }
            bucketErrors[trend.id] = nil
        } catch {
            if results[trend.id] == nil { bucketErrors[trend.id] = error.message }
        }
    }

    // MARK: Range

    var currentMonth: String { CalendarDate.month(of: today()) }

    /// The dates to fetch for a range, always ending with the current month.
    /// "All time" asks for as many months as the API allows (trimmed after);
    /// "Since" starts on its date, kept within those months and not after the end.
    /// - Parameters:
    ///   - range: The time range.
    ///   - sinceDate: The start for `.since`, `YYYY-MM-DD`.
    ///   - currentMonth: `YYYY-MM`.
    /// - Returns: The first and last date, `YYYY-MM-DD`.
    nonisolated static func range(_ range: TrendRange, sinceDate: String?,
                                  currentMonth: String) -> (from: String, to: String) {
        let to = CalendarDate.bounds(of: currentMonth).last
        let earliest = CalendarDate.bounds(of: CalendarDate.shiftMonth(currentMonth, by: 1 - maxMonths)).first
        let from: String = switch range {
        case .last3, .last6, .last12, .last24:
            CalendarDate.bounds(of: CalendarDate.shiftMonth(currentMonth, by: 1 - (range.months ?? 12))).first
        case .all: earliest
        case .since: min(max(sinceDate ?? earliest, earliest), to)
        }
        return (from, to)
    }

    /// Only the months from `month` on, in the total and every category; each
    /// category's totals are summed over those months.
    /// - Parameters:
    ///   - trend: The months to cut.
    ///   - month: The first month to keep, `YYYY-MM`.
    /// - Returns: The shorter trend.
    nonisolated static func cut(_ trend: CustomTrend, fromMonth month: String) -> CustomTrend {
        var result = trend
        result.buckets = trend.buckets.filter { $0.period >= month }
        result.series = trend.series.map { series in
            var kept = series
            kept.buckets = series.buckets.filter { $0.period >= month }
            kept.totalCents = kept.buckets.reduce(0) { $0 + $1.totalCents }
            kept.count = kept.buckets.reduce(0) { $0 + $1.count }
            return kept
        }
        return result
    }

    /// "All time" starts with the first month that has a match (the current
    /// month alone when nothing matched); each category drops the same months.
    /// - Parameter trend: The months to trim.
    /// - Returns: The shorter trend.
    nonisolated static func trimmed(_ trend: CustomTrend) -> CustomTrend {
        let drop = trend.buckets.firstIndex(where: \.hasMatches) ?? max(trend.buckets.count - 1, 0)
        var result = trend
        result.buckets = Array(trend.buckets.dropFirst(drop))
        result.series = trend.series.map { series in
            var kept = series
            kept.buckets = Array(series.buckets.dropFirst(drop))
            return kept
        }
        return result
    }

    /// "Last 12 months", "All time" or "Since 03/01/2026".
    /// - Parameter trend: The trend.
    /// - Returns: The localized text.
    func rangeLabel(_ trend: SavedTrend) -> String {
        if trend.range == .since, let date = trend.sinceDate {
            return String(localized: "trends.range.sinceDate \(Formats.current.date(date))")
        }
        return String(localized: trend.range.title)
    }

    /// "Last purchase today", "… yesterday", "… 12 days ago" (or "… on <date>"
    /// for a date after today); nil when nothing ever matched.
    /// - Parameters:
    ///   - lastDate: The latest matching expense's date, `YYYY-MM-DD`.
    ///   - today: Today as `YYYY-MM-DD`.
    /// - Returns: The localized text, or nil.
    nonisolated static func lastPurchaseText(_ lastDate: String?, today: String) -> String? {
        guard let lastDate else { return nil }
        let days = CalendarDate.days(from: lastDate, to: today)
        return switch days {
        case 0: String(localized: "trends.lastPurchase.today")
        case 1: String(localized: "trends.lastPurchase.yesterday")
        case 2...: String(localized: "trends.lastPurchase.daysAgo \(Formats.current.count(days))")
        default: String(localized: "trends.lastPurchase.on \(Formats.current.date(lastDate))")
        }
    }

    // MARK: List

    var isEmpty: Bool { phase == .loaded && trends.isEmpty }

    var rows: [SavedTrendRow] {
        trends.map { trend in
            let values = (results[trend.id]?.buckets ?? []).map { $0.value(trend.measure) }
            let detail = "\(matchDescription(trend)) · \(String(localized: trend.measure.title))"
            let summary = values.isEmpty ? "" : " " + String(localized: "trends.row.values \(String(values.count)) \(values.map(trend.measure.format).joined(separator: ", "))")
            return SavedTrendRow(id: trend.id, name: trend.name, detail: detail, values: values,
                                 accessibilityLabel: "\(trend.name), \(detail).\(summary)")
        }
    }

    /// "Merchant: Corner Market", "Category: Food" or "Note contains “weekly”",
    /// with the narrowing category after it ("Merchant: Corner Market · Transportation").
    /// - Parameter trend: The trend.
    /// - Returns: The localized text; "—" stands for a merchant or category that isn't loaded.
    func matchDescription(_ trend: SavedTrend) -> String {
        let match = switch trend.matchType {
        case .merchant: String(localized: "trends.match.merchant \(merchantName(trend) ?? "—")")
        case .category: String(localized: "trends.match.category \(categoryName(trend.categoryID) ?? "—")")
        case .note: String(localized: "trends.match.note \(trend.matchText ?? "")")
        }
        guard let narrowing = trend.narrowingCategoryID else { return match }
        return "\(match) · \(categoryName(narrowing) ?? "—")"
    }

    /// The name of the merchant a trend matches.
    /// - Parameter trend: The trend.
    /// - Returns: The name, or nil when it matches none or it isn't loaded.
    private func merchantName(_ trend: SavedTrend) -> String? {
        trend.merchantID.flatMap { id in merchants.first { $0.id == id }?.name }
    }

    /// A category's name.
    /// - Parameter id: The category, or nil.
    /// - Returns: The name, or nil when there is none.
    private func categoryName(_ id: String?) -> String? {
        id.flatMap { id in categories.first { $0.id == id }?.name }
    }

    // MARK: Selected trend

    var selectedTrend: SavedTrend? { trends.first { $0.id == selectedID } }

    var selectedResult: CustomTrend? { selectedID.flatMap { results[$0] } }

    var selectedBuckets: [TrendBucket]? { selectedResult?.buckets }

    /// Loading, loaded, or why the selected trend's months couldn't load.
    var detailPhase: LoadPhase {
        guard let selectedID else { return .loaded }
        if results[selectedID] != nil { return .loaded }
        return bucketErrors[selectedID].map(LoadPhase.failed) ?? .loading
    }

    /// Over the range's months, except year to date, which covers the whole current year.
    var stats: TrendStats? {
        guard let selectedID, let buckets = selectedBuckets else { return nil }
        var stats = TrendStats(buckets: buckets, measure: measure, currentMonth: currentMonth)
        if let year = yearBuckets[selectedID] {
            stats.yearToDate = year.reduce(0) { $0 + $1.value(measure) }
        }
        return stats
    }

    /// "Merchant: Corner Market", the range, "Tracking since March 2026" (or
    /// "No matches yet"), "Split by category" and "Last purchase 3 days ago".
    var pills: [String] {
        guard let trend = selectedTrend else { return [] }
        let since = stats?.since.map { String(localized: "trends.since \(CalendarDate.monthTitle($0))") }
            ?? String(localized: "trends.noMatches")
        var pills = [matchDescription(trend), rangeLabel(trend), since]
        if trend.splitByCategory { pills.append(String(localized: "trends.split.pill")) }
        if let lastPurchase = Self.lastPurchaseText(selectedResult?.lastDate, today: today()) {
            pills.append(lastPurchase)
        }
        return pills
    }

    var tiles: [TrendTile] {
        guard let stats, let buckets = selectedBuckets else { return [] }
        let month = currentMonth
        let change = ChangeText(current: stats.current, previous: stats.previous, measure: measure,
                                suffix: String(localized: "trends.tile.thisMonthVsLast"))
        let noMatches = String(localized: "trends.noMatches")
        return [
            TrendTile(id: "ytd", title: String(localized: "trends.tile.ytd"), valueText: measure.format(stats.yearToDate),
                      caption: String(month.prefix(4))),
            TrendTile(id: "average", title: String(localized: "trends.tile.average"),
                      valueText: measure.format(stats.monthlyAverage),
                      caption: change.tone == .none ? String(localized: "trends.tile.sameAsLast \(CalendarDate.monthName(month))") : nil,
                      change: change.tone == .none ? nil : change),
            TrendTile(id: "peak", title: String(localized: "trends.tile.peak"),
                      valueText: stats.peakPeriod == nil ? "—" : measure.format(stats.peakValue),
                      caption: stats.peakPeriod.map(CalendarDate.monthTitle) ?? noMatches),
            TrendTile(id: "visit", title: String(localized: "trends.tile.perVisit"),
                      valueText: stats.perVisitCents.map { Money.format($0) } ?? "—",
                      caption: String(localized: "trends.tile.lastMonths \(String(buckets.count))")),
        ]
    }

    var chartTitle: String {
        String(localized: "trends.chart.perMonth \(String(localized: measure.title))")
    }

    var bars: [TrendBarItem] {
        (selectedBuckets ?? []).map { bucket in
            let value = bucket.value(measure)
            return TrendBarItem(id: bucket.period, label: CalendarDate.shortMonthName(bucket.period), value: value,
                                accessibilityLabel: String(localized: "trends.bar.accessibility \(CalendarDate.monthTitle(bucket.period)) \(measure.format(value))"))
        }
    }

    // MARK: Split by category

    /// Only for a split trend whose months loaded.
    var isSplit: Bool { selectedTrend?.splitByCategory == true && selectedResult != nil }

    private var selectedSeries: [CustomTrend.Series] {
        (selectedResult?.series ?? []).sorted { $0.value(measure) > $1.value(measure) }
    }

    /// Each category's total over the range in the chosen measure, largest
    /// first; totals of zero or less get no bar.
    var categoryBars: [RankedBarItem] {
        guard isSplit else { return [] }
        return selectedSeries.filter { $0.value(measure) > 0 }.map { series in
            let category = categories.first { $0.id == series.categoryID }
            let name = category?.name ?? "—"
            let valueText = measure.format(series.value(measure))
            return RankedBarItem(
                id: series.categoryID, name: name, valueCents: series.value(measure),
                color: ChartPalette.color(isSaving: category?.isSaving ?? false, hex: category?.color, id: series.categoryID),
                isSaving: category?.isSaving ?? false, amountText: valueText, detailText: nil, change: nil,
                accessibilityLabel: String(localized: "trends.split.bar.accessibility \(name) \(valueText)"))
        }
    }

    /// One row per category: its total and a sparkline of its months.
    var categoryRows: [TrendCategoryRow] {
        guard isSplit else { return [] }
        return selectedSeries.map { series in
            let category = categories.first { $0.id == series.categoryID }
            let name = category?.name ?? "—"
            let values = series.buckets.map { $0.value(measure) }
            let totalText = measure.format(series.value(measure))
            return TrendCategoryRow(
                id: series.categoryID, name: name,
                color: ChartPalette.color(isSaving: category?.isSaving ?? false, hex: category?.color, id: series.categoryID),
                totalText: totalText, values: values,
                accessibilityLabel: String(localized: "trends.split.row.accessibility \(name) \(totalText) \(String(values.count)) \(values.map(measure.format).joined(separator: ", "))"))
        }
    }

    /// Highlights a category's bar; choosing it again clears the highlight.
    /// - Parameter id: The category.
    func highlightCategory(_ id: String) {
        highlightedCategoryID = highlightedCategoryID == id ? nil : id
    }

    var splitTitle: String {
        selectedTrend.map { String(localized: "trends.split.title \(rangeLabel($0))") } ?? ""
    }

    // MARK: A month's entries

    /// Selects a bar and lists its matching entries; selecting it again clears it.
    /// - Parameter period: The month, `YYYY-MM`.
    func selectMonth(_ period: String) async {
        guard period != selectedMonth else {
            clearMonth()
            return
        }
        guard let trend = selectedTrend, CalendarDate.isMonth(period) else { return }
        selectedMonth = period
        entries = []
        entriesPhase = .loading
        do throws(APIError) {
            let found = try await api.expenses(ExpenseQuery(month: period))
            guard selectedMonth == period, selectedID == trend.id else { return }
            entries = found.filter(trend.matches)
            entriesPhase = .loaded
        } catch {
            guard selectedMonth == period else { return }
            entriesPhase = .failed(error.message)
        }
    }

    /// Clears the selected month and its entries.
    func clearMonth() {
        selectedMonth = nil
        entries = []
        entriesPhase = .loaded
    }

    var entriesTitle: String? {
        selectedMonth.map { String(localized: "trends.entries.title \(CalendarDate.monthTitle($0))") }
    }

    var entriesEmptyText: String? {
        guard let selectedMonth, entriesPhase == .loaded, entries.isEmpty else { return nil }
        return String(localized: "trends.entries.none \(CalendarDate.monthName(selectedMonth))")
    }

    var entryRows: [TrendEntryRow] {
        entries.map { expense in
            var detail = [categoryName(expense.categoryID) ?? "—"]
            if let note = expense.note, !note.isEmpty { detail.append(note) }
            if expense.isRefund { detail.append(String(localized: "trends.entries.refund")) }
            return TrendEntryRow(id: expense.id, dateText: CalendarDate.shortDate(expense.date),
                                 merchant: expense.merchant.name, detail: detail.joined(separator: " · "),
                                 amountText: Money.format(expense.amountCents), isRefund: expense.isRefund)
        }
    }

    /// The selected month in Transactions, narrowed to the trend's matches.
    var transactionsLink: TransactionsLink? {
        guard let month = selectedMonth, let trend = selectedTrend else { return nil }
        switch trend.matchType {
        case .category: return TransactionsLink(month: month, categoryID: trend.categoryID)
        case .merchant: return TransactionsLink(month: month, categoryID: trend.narrowingCategoryID, search: merchantName(trend))
        case .note: return TransactionsLink(month: month, categoryID: trend.narrowingCategoryID, search: trend.matchText)
        }
    }

    /// Shows the selected month in Transactions. Does nothing when no month is selected.
    func openInTransactions() {
        if let link = transactionsLink { openTransactions(link) }
    }

    // MARK: New trend

    var canCreate: Bool { phase == .loaded }

    /// Opens the sheet for a new trend.
    func startNewTrend() {
        guard canCreate else { return }
        newTrend = NewTrendViewModel(categories: categories, merchants: merchants, api: api, today: today()) { [weak self] trend in
            await self?.added(trend)
        }
    }

    // MARK: Edit and delete

    /// Opens the sheet for a saved trend.
    /// - Parameter id: The trend.
    func edit(_ id: String) {
        guard canCreate, let trend = trends.first(where: { $0.id == id }) else { return }
        newTrend = NewTrendViewModel(categories: categories, merchants: merchants, api: api, today: today(),
                                     editing: trend) { [weak self] saved in
            await self?.edited(saved)
        }
    }

    /// Its months are fetched again, since the match or range may have changed.
    /// Selects the trend and shows its saved measure.
    /// - Parameter trend: The trend as saved.
    private func edited(_ trend: SavedTrend) async {
        results[trend.id] = nil
        yearBuckets[trend.id] = nil
        selectedID = trend.id
        measure = trend.measure
        await load()
    }

    var confirmsDelete: Bool {
        get { deleteTarget != nil }
        set { if !newValue { deleteTarget = nil } }
    }

    /// Opens the delete confirmation.
    /// - Parameter id: The trend.
    func requestDelete(_ id: String) {
        deleteTarget = trends.first { $0.id == id }
    }

    var deleteTitle: String {
        String(localized: "trends.delete.title \(deleteTarget?.name ?? "")")
    }

    var showsActionError: Bool {
        get { actionError != nil }
        set { if !newValue { actionError = nil } }
    }

    /// Deletes the trend; when it was the selected one, the first one left is selected.
    /// Takes the trend itself: the dialog clears `deleteTarget` as it closes, before this runs.
    /// A failure keeps it and shows why.
    /// - Parameter target: The trend the dialog named.
    func delete(_ target: SavedTrend) async {
        deleteTarget = nil
        do throws(APIError) {
            try await api.deleteSavedTrend(id: target.id)
        } catch {
            actionError = error.message
            return
        }
        trends.removeAll { $0.id == target.id }
        results[target.id] = nil
        yearBuckets[target.id] = nil
        bucketErrors[target.id] = nil
        if selectedID == target.id { selectedID = trends.first?.id }
    }

    /// Adds a new trend to the list, selects it and loads its months.
    /// - Parameter trend: The trend as saved.
    private func added(_ trend: SavedTrend) async {
        trends.append(trend)
        selectedID = trend.id
        await loadBuckets(trend)
    }
}
