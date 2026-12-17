import SwiftUI

/// The search's year and month as one control: a year, then optionally one of its months.
struct SearchPeriodMenu: View {
    let label: String
    let years: [Int]
    @Binding var year: Int?
    @Binding var month: Int?

    var body: some View {
        Menu {
            Picker("search.filter.year", selection: $year) {
                Text("search.filter.anyYear").tag(Int?.none)
                ForEach(years, id: \.self) { Text(String($0)).tag(Int?.some($0)) }
            }
            .pickerStyle(.inline)
            Picker("search.filter.month", selection: $month) {
                Text("search.period.allMonths").tag(Int?.none)
                ForEach(1...12, id: \.self) { Text(SearchViewModel.monthName($0)).tag(Int?.some($0)) }
            }
            .pickerStyle(.inline)
        } label: {
            Label(label, systemImage: "calendar")
        }
        .fixedSize()
        .accessibilityLabel(Text("search.filter.period \(label)"))
    }
}
