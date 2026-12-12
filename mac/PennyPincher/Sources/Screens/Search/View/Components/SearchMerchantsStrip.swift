import SwiftUI

/// Stored merchants whose name matches the search, most used first; choosing one searches for it exactly.
struct SearchMerchantsStrip: View {
    let merchants: [SearchMerchant]
    let onChoose: (SearchMerchant) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack {
                Text("search.merchants.title").font(.caption).foregroundStyle(.secondary)
                ForEach(merchants) { merchant in
                    Button { onChoose(merchant) } label: {
                        Text("search.merchants.item \(merchant.name) \(merchant.entries) \(Money.format(merchant.totalCents))")
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                }
            }
        }
    }
}
