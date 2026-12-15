import SwiftUI

/// The month, its left over (large), then net income (green) and spent (blue).
struct MenuBarTotals: View {
    var viewModel: MenuBarViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(viewModel.monthTitle)
                .font(.caption)
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(viewModel.leftOverText)
                    .font(.system(size: 28, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(viewModel.leftOverTint)
                Text("menuBar.leftOver")
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
            HStack {
                Text(viewModel.netIncomeText)
                    .foregroundStyle(Color.income)
                Spacer()
                Text(viewModel.spentText)
                    .foregroundStyle(Color.spending)
            }
            .font(.caption)
            .monospacedDigit()
            if let message = viewModel.errorMessage {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        }
        .padding(16)
    }
}
