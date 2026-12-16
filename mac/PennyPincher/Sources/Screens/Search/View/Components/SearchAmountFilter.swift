import SwiftUI

/// The size of the amount: from and to (refunds by their absolute value; income by net).
struct SearchAmountFilter: View {
    let filter: SearchFilter
    let onChange: (SearchFilter) -> Void
    @State private var minimum = ""
    @State private var maximum = ""

    var body: some View {
        Form {
            MoneyField(title: "search.amount.min", text: $minimum, invalid: !valid(minimum))
            MoneyField(title: "search.amount.max", text: $maximum, invalid: !valid(maximum))
            Button("search.amount.apply", action: apply)
                .disabled(!valid(minimum) || !valid(maximum))
        }
        .frame(width: 260)
        .onAppear {
            minimum = filter.minAmountCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
            maximum = filter.maxAmountCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
        }
    }

    private func valid(_ text: String) -> Bool {
        text.trimmingCharacters(in: .whitespaces).isEmpty || (Money.parse(text).map { $0 >= 0 } ?? false)
    }

    private func apply() {
        var next = filter
        next.minAmountCents = Money.parse(minimum)
        next.maxAmountCents = Money.parse(maximum)
        onChange(next)
    }
}
