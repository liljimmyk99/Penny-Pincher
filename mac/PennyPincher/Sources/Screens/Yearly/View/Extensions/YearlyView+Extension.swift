import SwiftUI

extension YearlyView {
    /// The screen appeared: loads the year.
    func load() async {
        await viewModel.load()
    }

    /// Retry on the failed state: loads the year again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// The year changed: loads the new one.
    func yearChanged() {
        Task { await viewModel.yearChanged() }
    }

    /// The year switcher's back button: shows the year before.
    func previousYear() {
        viewModel.previousYear()
    }

    /// The year switcher's forward button: shows the year after.
    func nextYear() {
        viewModel.nextYear()
    }

    /// Click on a month's pair of bars: opens its Summary.
    /// - Parameter month: `YYYY-MM`.
    func openMonth(_ month: String) {
        viewModel.open(month)
    }

    /// A month's row was clicked: opens its Summary.
    func tableSelectionChanged() {
        if let month = viewModel.selectedMonth {
            viewModel.open(month)
        }
    }

    /// The averages chart has nothing to select.
    /// - Parameter id: Unused.
    func ignore(_ id: String) {}
}
