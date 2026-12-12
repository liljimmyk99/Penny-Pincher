import SwiftUI

/// Type, year, month, category, source and refunds filters; the text is the toolbar's search field.
struct SearchFilterBar: View {
    let filter: SearchFilter
    let counts: SearchCounts
    let years: [Int]
    let categories: [ExpenseCategory]
    let sources: [IncomeSource]
    let onChange: (SearchFilter) -> Void
    let onClear: () -> Void
    @State private var showsAmounts = false

    var body: some View {
        HStack(spacing: 10) {
            Picker("search.filter.type", selection: kind) {
                Text("search.kind.all \(counts.total)").tag(SearchKind?.none)
                Text("search.kind.expenses \(counts.expenses)").tag(SearchKind?.some(.expense))
                Text("search.kind.income \(counts.income)").tag(SearchKind?.some(.income))
            }
            .pickerStyle(.segmented)
            .fixedSize()
            Picker("search.filter.year", selection: year) {
                Text("search.filter.anyYear").tag(Int?.none)
                ForEach(years, id: \.self) { Text(String($0)).tag(Int?.some($0)) }
            }
            .fixedSize()
            Picker("search.filter.month", selection: month) {
                Text("search.filter.anyMonth").tag(Int?.none)
                ForEach(1...12, id: \.self) { Text(Self.monthName($0)).tag(Int?.some($0)) }
            }
            .fixedSize()
            Picker("search.filter.category", selection: category) {
                Text("search.filter.anyCategory").tag(String?.none)
                ForEach(categories) { Text($0.name).tag(String?.some($0.id)) }
            }
            .fixedSize()
            Picker("search.filter.source", selection: source) {
                Text("search.filter.anySource").tag(String?.none)
                ForEach(sources) { Text($0.name).tag(String?.some($0.id)) }
            }
            .fixedSize()
            Toggle("search.filter.refunds", isOn: refunds).toggleStyle(.button)
            Button("search.filter.amount", systemImage: "dollarsign.circle") { showsAmounts = true }
                .popover(isPresented: $showsAmounts) {
                    SearchAmountFilter(filter: filter, onChange: onChange).padding()
                }
            if !filter.isEmpty {
                Button("search.filter.clear", action: onClear)
            }
            Spacer(minLength: 0)
        }
    }

    private static func monthName(_ month: Int) -> String {
        Formats.current.calendar().standaloneMonthSymbols[month - 1]
    }

    private var kind: Binding<SearchKind?> { edit(\.kind) }
    private var year: Binding<Int?> { edit(\.year) }
    private var month: Binding<Int?> { edit(\.month) }
    private var category: Binding<String?> { edit(\.categoryID) }
    private var source: Binding<String?> { edit(\.sourceID) }
    private var refunds: Binding<Bool> { edit(\.refundsOnly) }

    private func edit<Value>(_ path: WritableKeyPath<SearchFilter, Value>) -> Binding<Value> {
        Binding(get: { filter[keyPath: path] }, set: { value in
            var next = filter
            next[keyPath: path] = value
            onChange(next)
        })
    }
}
