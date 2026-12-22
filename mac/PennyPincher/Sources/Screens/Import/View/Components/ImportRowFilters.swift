import SwiftUI

/// Sheet, year, month, status and search for the review list.
struct ImportRowFilters: View {
    let filter: ImportRowFilter
    let years: [Int]
    let onChange: (ImportRowFilter) -> Void
    let onSearch: (String) -> Void
    @State private var search = ""

    var body: some View {
        HStack {
            Picker("import.filter.sheet", selection: binding(\.sheet)) {
                Text("import.filter.all").tag(ImportSheet?.none)
                Text("import.sheet.expenses").tag(ImportSheet?.some(.expenses))
                Text("import.sheet.income").tag(ImportSheet?.some(.income))
            }
            Picker("import.filter.year", selection: binding(\.year)) {
                Text("import.filter.all").tag(Int?.none)
                ForEach(years, id: \.self) { Text(verbatim: String($0)).tag(Int?.some($0)) }
            }
            Picker("import.filter.month", selection: binding(\.month)) {
                Text("import.filter.all").tag(Int?.none)
                ForEach(1...12, id: \.self) { Text(verbatim: Calendar.current.monthSymbols[$0 - 1]).tag(Int?.some($0)) }
            }
            Picker("import.filter.status", selection: binding(\.status)) {
                Text("import.filter.all").tag(ImportRowStatus?.none)
                Text("import.row.ready").tag(ImportRowStatus?.some(.ready))
                Text("import.row.problem").tag(ImportRowStatus?.some(.problem))
                Text("import.row.skipped").tag(ImportRowStatus?.some(.skipped))
            }
            TextField("import.filter.search", text: $search)
                .textFieldStyle(.roundedBorder)
                .frame(minWidth: 140)
        }
        .task(id: search) {
            guard search != filter.query else { return }
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            onSearch(search)
        }
    }

    /// A picker's binding to one filter field. A change goes out through `onChange` as a whole new
    /// filter.
    /// - Parameter key: The filter's field.
    /// - Returns: The binding.
    private func binding<Value>(_ key: WritableKeyPath<ImportRowFilter, Value>) -> Binding<Value> {
        Binding(get: { filter[keyPath: key] }, set: { value in
            var next = filter
            next[keyPath: key] = value
            onChange(next)
        })
    }
}
