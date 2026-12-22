import Foundation
import Observation
import SwiftUI

/// Yearly (web/AGENTS.md "Yearly"): year-to-date figures with monthly
/// averages, income vs. spent paired bars, left over per month, ranked bars of each category's
/// monthly average, and the month-by-month table. Choosing a month opens its
/// Summary.
@MainActor
@Observable
final class YearlyViewModel {
    private(set) var phase: LoadPhase = .loading
    private(set) var summary: YearlySummary?
    /// The label shown in "Labelled spending"; nil is the first.
    var selectedLabelID: String?
    var year: Int
    /// A month picked in the table; it opens that month's Summary, then clears.
    var selectedMonth: String?

    /// Set by the window: show that month's Summary.
    @ObservationIgnored var openMonth: @MainActor (String) -> Void = { _ in }
    @ObservationIgnored private let api: SummariesAPI

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads the yearly summary.
    ///   - today: Today as `YYYY-MM-DD`; its year is shown first.
    init(api: SummariesAPI, today: String = CalendarDate.today()) {
        self.api = api
        year = CalendarDate.year(of: today)
    }

    // MARK: Loading

    /// Loads the year on screen. A failure shows the failed state.
    func load() async {
        if summary == nil { phase = .loading }
        await fetch()
    }

    /// Loads the new year. A failure replaces the old year's figures, which would sit under the
    /// new year's title.
    func yearChanged() async {
        await fetch()
    }

    /// Reads the year on screen. Drops the answer, or the failure, if the year changed meanwhile.
    private func fetch() async {
        let requested = year
        do throws(APIError) {
            let found = try await api.yearlySummary(year: requested)
            guard requested == year else { return }
            summary = found
            phase = .loaded
        } catch {
            guard requested == year else { return }
            phase = .failed(error.message)
        }
    }

    /// Shows the year before.
    func previousYear() { year -= 1 }
    /// Shows the year after.
    func nextYear() { year += 1 }
    var yearTitle: String { String(year) }
    var previousYearTitle: String { String(year - 1) }
    var nextYearTitle: String { String(year + 1) }

    // MARK: Figures

    /// `total ÷ months with entries`, rounded half away from zero, in integer cents.
    /// - Parameters:
    ///   - total: Integer cents.
    ///   - months: How many months have entries.
    /// - Returns: Integer cents; 0 when there are none.
    static func averageCents(_ total: Int, months: Int) -> Int {
        guard months > 0 else { return 0 }
        let half = months / 2
        return (total >= 0 ? total + half : total - half) / months
    }

    /// A figure's monthly average over the year's months with entries.
    /// - Parameter total: Integer cents.
    /// - Returns: Integer cents.
    private func average(_ total: Int) -> Int {
        Self.averageCents(total, months: summary?.averageMonthCount ?? 0)
    }

    var tiles: [FigureTileItem] {
        guard let summary else { return [] }
        let totals = summary.totals
        let muted = summary.averageMonthCount == 0
        /// One figure's tile, with its monthly average below. Greyed in a year without entries.
        /// - Parameters:
        ///   - id: The tile's id.
        ///   - title: Its title.
        ///   - cents: Integer cents.
        ///   - tint: The amount's colour.
        /// - Returns: The tile.
        func tile(_ id: String, _ title: LocalizedStringKey, _ cents: Int, _ tint: Color) -> FigureTileItem {
            FigureTileItem(id: id, title: title, value: Money.format(cents), tint: muted ? .secondary : tint,
                           detail: String(localized: "yearly.tile.average \(Money.format(average(cents)))"))
        }
        return [
            tile("net", "summary.tile.net", totals.netCents, .income),
            tile("spent", "summary.tile.spent", totals.spentCents, .primary),
            tile("saved", "summary.tile.saved", totals.savingCents, .saving),
            tile("left", "summary.tile.left", totals.leftOverCents, totals.leftOverCents < 0 ? .red : .primary),
        ]
    }

    var pairedBars: [PairedBarItem] {
        (summary?.months ?? []).map { month in
            PairedBarItem(
                id: month.month, label: CalendarDate.shortMonthName(month.month), netCents: month.netCents,
                spentCents: month.spentCents,
                accessibilityLabel: String(localized: "yearly.bar.accessibility \(CalendarDate.monthName(month.month)) \(Money.format(month.netCents)) \(Money.format(month.spentCents))"))
        }
    }

    /// What each month with entries left over; an overspent month reads "$X over".
    var leftOverBars: [LeftOverBarItem] {
        (summary?.months ?? []).filter(\.hasEntries).map { month in
            let cents = month.leftOverCents
            let amount = Money.format(abs(cents))
            let name = CalendarDate.monthName(month.month)
            return LeftOverBarItem(
                id: month.month, label: CalendarDate.shortMonthName(month.month), cents: cents,
                text: cents < 0 ? String(localized: "yearly.leftOver.over \(amount)") : amount,
                accessibilityLabel: cents < 0
                    ? String(localized: "yearly.leftOver.accessibility.over \(name) \(amount)")
                    : String(localized: "yearly.leftOver.accessibility.left \(name) \(amount)"))
        }
    }

    /// Each category's monthly average, largest first; zero averages are left out.
    var averageItems: [RankedBarItem] {
        guard let summary else { return [] }
        return summary.categories
            .filter { $0.monthlyAverageCents != 0 }
            .sorted { $0.monthlyAverageCents > $1.monthlyAverageCents }
            .map { category in
                RankedBarItem(
                    id: category.id, name: category.name, valueCents: category.monthlyAverageCents,
                    color: ChartPalette.color(isSaving: category.isSaving, hex: category.color, id: category.id),
                    isSaving: category.isSaving, amountText: Money.format(category.monthlyAverageCents),
                    detailText: nil, change: nil,
                    accessibilityLabel: String(localized: "yearly.average.accessibility \(category.name) \(Money.format(category.monthlyAverageCents))"))
            }
    }

    /// Each label used this year, with a bar per month and its categories.
    var labelSpending: [LabelSpending] {
        guard let summary else { return [] }
        let categories = Dictionary(uniqueKeysWithValues: summary.categories.map { ($0.id, $0) })
        return summary.labels.filter { !$0.categories.isEmpty }.map { label in
            LabelSpending(
                id: label.id, name: label.name, totalText: Money.format(label.totalCents),
                categories: label.categories.map { total in
                    let category = categories[total.categoryID]
                    return LabelSpending.bar(total, name: category?.name ?? "", hex: category?.color,
                                             isSaving: category?.isSaving ?? false)
                },
                months: zip(summary.months, label.monthCents).map { month, cents in
                    LabelSpending.Month(id: month.month, title: CalendarDate.shortMonthName(month.month), cents: cents)
                })
        }
    }

    var hasData: Bool { (summary?.averageMonthCount ?? 0) > 0 }

    // MARK: Table

    var rows: [YearlyRow] {
        (summary?.months ?? []).map { month in
            YearlyRow(id: month.month, title: CalendarDate.monthName(month.month),
                      netText: month.hasEntries ? Money.format(month.netCents) : "—",
                      spentText: month.hasEntries ? Money.format(month.spentCents) : "—",
                      leftOverText: month.hasEntries ? Money.format(month.leftOverCents) : "—",
                      leftOverCents: month.leftOverCents, hasEntries: month.hasEntries)
        }
    }

    var totalRow: YearlyRow? {
        summary.map { row("total", String(localized: "yearly.table.total"), $0.totals.netCents, $0.totals.spentCents,
                          $0.totals.leftOverCents) }
    }

    var averageRow: YearlyRow? {
        summary.map {
            row("average", String(localized: "yearly.table.average"), average($0.totals.netCents),
                average($0.totals.spentCents), average($0.totals.leftOverCents))
        }
    }

    /// A total or average row of the table.
    /// - Parameters:
    ///   - id: The row's id.
    ///   - title: The row's title.
    ///   - net: Income in integer cents.
    ///   - spent: Integer cents.
    ///   - left: Left over, in integer cents.
    /// - Returns: The row, with amounts as text.
    private func row(_ id: String, _ title: String, _ net: Int, _ spent: Int, _ left: Int) -> YearlyRow {
        YearlyRow(id: id, title: title, netText: Money.format(net), spentText: Money.format(spent),
                  leftOverText: Money.format(left), leftOverCents: left, hasEntries: true)
    }

    // MARK: Opening a month

    /// Opens that month's Summary (the table row or the chart pair).
    /// - Parameter month: `YYYY-MM`; anything else only clears the table's selection.
    func open(_ month: String) {
        selectedMonth = nil
        guard CalendarDate.isMonth(month) else { return }
        openMonth(month)
    }
}
