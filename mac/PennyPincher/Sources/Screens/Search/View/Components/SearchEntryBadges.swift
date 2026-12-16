import SwiftUI

/// Refund, Income and Not confirmed, as text pills.
struct SearchEntryBadges: View {
    let entry: SearchEntry
    @Environment(\.showsUnconfirmed) private var showsUnconfirmed

    var body: some View {
        HStack(spacing: 4) {
            if entry.isRefund { Pill(text: Text("search.badge.refund"), foreground: .refund, background: .refundBackground) }
            if entry.kind == .income { Pill(text: Text("search.badge.income"), foreground: .income, background: .income.opacity(0.15)) }
            if !entry.confirmed && showsUnconfirmed {
                Pill(text: Text("search.badge.unconfirmed"), foreground: .unconfirmed, background: .unconfirmedBackground)
            }
        }
    }
}
