import SwiftUI

/// The merchant, and below it a refund's "Refund for …" link or what
/// happened to an original.
struct MerchantCell: View {
    let row: TransactionRow
    let onShowOriginal: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Text(row.merchant)
                ForEach(row.labelNames, id: \.self) { name in
                    Pill(text: Text(name), foreground: .secondary, background: Color.secondary.opacity(0.15))
                }
            }
            if let text = row.refundForText {
                Button(text) { onShowOriginal(row.id) }
                    .buttonStyle(.link)
                    .font(.caption)
                    .help(Text("transactions.showOriginal"))
            }
            if let status = row.originalStatus {
                Text(status.text)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }
}
