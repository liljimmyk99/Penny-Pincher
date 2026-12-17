import SwiftUI

/// All, Refunds or Not linked; in the toolbar beside the search field, in months with refunds.
struct RefundFilterPicker: View {
    @Binding var refundFilter: RefundFilter?

    var body: some View {
        Picker("transactions.filter.refundsLabel", selection: $refundFilter) {
            Text("transactions.filter.all").tag(RefundFilter?.none)
            ForEach(RefundFilter.allCases, id: \.self) { filter in
                Text(filter.title).tag(Optional(filter))
            }
        }
        .pickerStyle(.segmented)
        .fixedSize()
    }
}
