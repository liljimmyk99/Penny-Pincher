import SwiftUI

/// The new trend's time range, with a date picker for "Since a date".
struct NewTrendRangeField: View {
    @Bindable var viewModel: NewTrendViewModel

    var body: some View {
        Picker("trends.new.range", selection: $viewModel.range) {
            ForEach(TrendRange.allCases) { range in
                Text(range.title).tag(range)
            }
        }
        if viewModel.showsSinceDate {
            DatePicker("trends.new.sinceDate", selection: $viewModel.sinceDate.calendarDate, displayedComponents: .date)
                .pickerDateFormat()
            FieldError(message: viewModel.error(.since))
        }
    }
}
