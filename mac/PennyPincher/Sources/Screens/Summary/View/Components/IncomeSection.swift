import SwiftUI

/// Income per source, with an "All sources combined" line, in the chosen
/// income view (gross, taxable or net). A source opens a sheet with its entries.
struct IncomeSection: View {
    @Binding var view: Preferences.IncomeView
    let rows: [IncomeSourceRow]
    let combined: IncomeSourceRow?
    let onOpen: (String) -> Void
    let onAdd: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("summary.income.title")
                    .font(.headline)
                Spacer()
                Picker("summary.income.view", selection: $view) {
                    ForEach(Preferences.IncomeView.allCases, id: \.self) { option in
                        Text(option.title).tag(option)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 220)
                .disabled(rows.isEmpty)
            }
            if rows.isEmpty {
                EmptyPanel(message: "summary.income.empty", actionTitle: "summary.income.add", action: onAdd)
            } else {
                VStack(spacing: 0) {
                    ForEach(rows) { row in
                        IncomeSourceButton(row: row, onOpen: { onOpen(row.id) })
                        Divider()
                    }
                    if let combined {
                        HStack {
                            Text(combined.name).fontWeight(.semibold)
                            Spacer()
                            Text(combined.valueText)
                                .monospacedDigit()
                                .fontWeight(.semibold)
                                .foregroundStyle(Color.income)
                        }
                        .padding(.vertical, 6)
                        .padding(.horizontal, 10)
                        .accessibilityElement(children: .combine)
                    }
                }
                .background(.background.secondary, in: .rect(cornerRadius: 8))
            }
        }
    }
}
