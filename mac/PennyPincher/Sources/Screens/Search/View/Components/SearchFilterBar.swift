import SwiftUI

/// The type tabs (All, Transactions, Incomes), the period, a Filters button for the rest and a
/// chip per active filter; the text is the toolbar's search field.
struct SearchFilterBar: View {
    let filter: SearchFilter
    let counts: SearchCounts
    let years: [Int]
    let periodLabel: String
    let chips: [ActiveSearchFilter]
    let categories: [ExpenseCategory]
    let sources: [IncomeSource]
    let labels: [SpendingLabel]
    let onChange: (SearchFilter) -> Void
    let onClear: () -> Void
    @State private var showsFilters = false

    var body: some View {
        HStack(spacing: 10) {
            Picker("search.filter.type", selection: kind) {
                Text("search.kind.all \(counts.total)").tag(SearchKind?.none)
                Text("search.kind.expenses \(counts.expenses)").tag(SearchKind?.some(.expense))
                Text("search.kind.income \(counts.income)").tag(SearchKind?.some(.income))
            }
            .pickerStyle(.segmented)
            .fixedSize()
            SearchPeriodMenu(label: periodLabel, years: years, year: edit(\.year), month: edit(\.month))
            Button(chips.isEmpty ? String(localized: "search.filter.filters") : String(localized: "search.filter.filters.count \(chips.count)"),
                   systemImage: "line.3.horizontal.decrease.circle") { showsFilters = true }
                .popover(isPresented: $showsFilters) {
                    SearchFiltersPopover(filter: filter, categories: categories, sources: sources, labels: labels,
                                         category: edit(\.categoryID), source: edit(\.sourceID),
                                         refunds: edit(\.refundsOnly), label: edit(\.labelID), onChange: onChange)
                }
            ForEach(chips) { chip in
                SearchFilterChip(chip: chip, onRemove: remove)
            }
            if filter.hasFilters {
                Button("search.filter.clear", action: onClear)
            }
            Spacer(minLength: 0)
        }
    }

    private var kind: Binding<SearchKind?> {
        Binding(get: { filter.kind }, set: { onChange(filter.withKind($0)) })
    }

    /// A chip's remove button: applies the search without that filter.
    /// - Parameter chip: The chip.
    private func remove(_ chip: ActiveSearchFilter) { onChange(chip.cleared) }

    /// A control's binding to one filter field. A change goes out through `onChange` as a whole new
    /// filter.
    /// - Parameter path: The filter's field.
    /// - Returns: The binding.
    private func edit<Value>(_ path: WritableKeyPath<SearchFilter, Value>) -> Binding<Value> {
        Binding(get: { filter[keyPath: path] }, set: { value in
            var next = filter
            next[keyPath: path] = value
            onChange(next)
        })
    }
}
