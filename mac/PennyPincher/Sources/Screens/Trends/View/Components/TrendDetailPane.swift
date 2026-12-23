import SwiftUI

/// The selected trend: its definition, the Amount/Count toggle, figures, bars
/// per month and the selected month's entries, with a menu to edit or delete it.
struct TrendDetailPane: View {
    @Bindable var viewModel: CustomTrendsViewModel
    let onRetry: () -> Void
    let onSelectMonth: (String) -> Void
    let onClearMonth: () -> Void
    let onOpenTransactions: () -> Void
    let onHighlightCategory: (String) -> Void
    let onEdit: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        if let trend = viewModel.selectedTrend {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(trend.name)
                            .font(.title2.weight(.semibold))
                        Spacer()
                        Picker("trends.measure", selection: $viewModel.measure) {
                            ForEach(TrendMeasure.allCases) { measure in
                                Text(measure.title).tag(measure)
                            }
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                        .frame(width: 180)
                        Menu("trends.actions", systemImage: "ellipsis.circle") {
                            SavedTrendActions(id: trend.id, onEdit: onEdit, onDelete: onDelete)
                        }
                        .menuStyle(.borderlessButton)
                        .labelStyle(.iconOnly)
                        .fixedSize()
                        .help(Text("trends.actions"))
                    }
                    TrendPills(pills: viewModel.pills)
                    if let message = viewModel.detailPhase.errorMessage {
                        TrendLoadFailed(message: message, onRetry: onRetry)
                    } else if viewModel.detailPhase == .loading {
                        ProgressView("common.loading")
                            .frame(maxWidth: .infinity)
                    } else {
                        TrendTiles(tiles: viewModel.tiles)
                        Text(viewModel.chartTitle)
                            .font(.headline)
                        TrendBarsChart(items: viewModel.bars, selectedID: viewModel.selectedMonth,
                                       title: viewModel.chartTitle, onSelect: onSelectMonth)
                        // The chart takes only clicks; this is its keyboard and VoiceOver equivalent.
                        Picker("trends.chart.hint", selection: monthSelection) {
                            Text("trends.chart.noMonth").tag(String?.none)
                            ForEach(viewModel.bars) { bar in
                                Text(CalendarDate.monthTitle(bar.id)).tag(String?.some(bar.id))
                            }
                        }
                        .fixedSize()
                        if viewModel.isSplit {
                            TrendSplitSection(title: viewModel.splitTitle, bars: viewModel.categoryBars,
                                              rows: viewModel.categoryRows,
                                              highlightedID: viewModel.highlightedCategoryID,
                                              onSelect: onHighlightCategory)
                        }
                        if let title = viewModel.entriesTitle {
                            TrendMonthEntries(title: title, phase: viewModel.entriesPhase, rows: viewModel.entryRows,
                                              emptyText: viewModel.entriesEmptyText,
                                              canOpenTransactions: viewModel.transactionsLink != nil,
                                              onOpenTransactions: onOpenTransactions, onClose: onClearMonth)
                        }
                    }
                }
                .padding(16)
            }
        } else {
            ContentUnavailableView(String(localized: "trends.selectTrend"), systemImage: "chart.bar")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
