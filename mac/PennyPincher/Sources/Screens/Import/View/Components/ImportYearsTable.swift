import SwiftUI

/// The By year table of the review.
struct ImportYearsTable: View {
    let years: [ImportYear]

    var body: some View {
        Table(years) {
            TableColumn("import.years.year") { year in
                Text(verbatim: String(year.year)).monospacedDigit()
            }
            TableColumn("import.years.months") { year in
                Text(verbatim: Formats.current.count(year.months)).monospacedDigit()
            }
            TableColumn("import.years.expenses") { year in
                Text(verbatim: Formats.current.count(year.expenseRows)).monospacedDigit()
            }
            TableColumn("import.years.income") { year in
                Text(verbatim: Formats.current.count(year.incomeRows)).monospacedDigit()
            }
            TableColumn("import.years.spent") { year in
                Text(Money.format(year.spentCents)).monospacedDigit()
            }
            TableColumn("import.years.problems") { year in
                Text(verbatim: Formats.current.count(year.rowsWithProblems))
                    .monospacedDigit()
                    .foregroundStyle(year.rowsWithProblems > 0 ? Color.unconfirmed : Color.secondary)
            }
        }
        .frame(height: CGFloat(max(years.count, 1)) * 28 + 36)
    }
}
