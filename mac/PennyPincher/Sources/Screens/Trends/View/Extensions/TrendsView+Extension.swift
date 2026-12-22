import SwiftUI

extension TrendsView {
    /// The screen appeared: loads the view that is showing.
    func loadOnAppear() async {
        await viewModel.load()
    }

    /// The view was switched, or Retry: loads the one that is showing.
    func load() {
        Task { await viewModel.load() }
    }

    // MARK: Custom trends

    /// Retry on a trend that failed: loads its months again.
    func retryTrend() {
        Task { await viewModel.custom.retrySelected() }
    }

    /// Click on a bar: lists that month's matching entries.
    /// - Parameter period: The month, `YYYY-MM`.
    func selectMonth(_ period: String) {
        Task { await viewModel.custom.selectMonth(period) }
    }

    /// Closing the month's entries: clears the selected bar.
    func clearMonth() {
        viewModel.custom.clearMonth()
    }

    /// Open in Transactions: shows the month there, narrowed to the trend.
    func openInTransactions() {
        viewModel.custom.openInTransactions()
    }

    /// Click on a category's bar: highlights it, or stops.
    /// - Parameter id: The category.
    func highlightCategory(_ id: String) {
        viewModel.custom.highlightCategory(id)
    }

    /// New trend: opens the sheet.
    func newTrend() {
        viewModel.custom.startNewTrend()
    }

    /// Save in the sheet: saves the new or edited trend and closes it when that worked.
    func saveNewTrend() {
        guard let editor = viewModel.custom.newTrend else { return }
        Task { if await editor.save() { viewModel.custom.newTrend = nil } }
    }

    /// Cancel in the sheet: closes it.
    func cancelNewTrend() {
        viewModel.custom.newTrend = nil
    }

    /// Edit on a trend: opens the sheet for it.
    /// - Parameter id: The trend.
    func editTrend(_ id: String) {
        viewModel.custom.edit(id)
    }

    /// Delete on a trend: asks for confirmation.
    /// - Parameter id: The trend.
    func requestDeleteTrend(_ id: String) {
        viewModel.custom.requestDelete(id)
    }

    /// Delete in the dialog: deletes the trend it asked about, read before the dialog clears it.
    func confirmDeleteTrend() {
        guard let target = viewModel.custom.deleteTarget else { return }
        Task { await viewModel.custom.delete(target) }
    }

    /// Cancel in the dialog: deletes nothing.
    func cancelDeleteTrend() {
        viewModel.custom.confirmsDelete = false
    }

    // MARK: By category

    /// The year switcher's back button: shows the year before.
    func previousYear() {
        viewModel.byCategory.previousYear()
    }

    /// The year switcher's forward button: shows the year after.
    func nextYear() {
        viewModel.byCategory.nextYear()
    }

    /// The year changed: loads the new one.
    func yearChanged() {
        Task { await viewModel.byCategory.yearChanged() }
    }

    /// Click on a month's pair of bars: selects that month.
    /// - Parameter id: The month's index as text, "0" for January.
    func selectYearMonth(_ id: String) {
        if let index = Int(id) { viewModel.byCategory.selectMonth(index) }
    }

    /// Click on a mover: charts that category, or all spending again.
    /// - Parameter id: The category.
    func toggleCategory(_ id: String) {
        viewModel.byCategory.toggleCategory(id)
    }

    /// Another label in By category: reads the year again.
    func labelChanged() {
        Task { await viewModel.byCategory.labelChanged() }
    }
}
