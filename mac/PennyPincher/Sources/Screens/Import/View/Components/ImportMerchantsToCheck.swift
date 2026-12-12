import SwiftUI

/// Merchant spellings no stored merchant matches exactly, with the closest stored one.
struct ImportMerchantsToCheck: View {
    let items: [ImportMerchantToCheck]
    let isWorking: Bool
    let onUse: (String, ImportMerchantToCheck) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("import.merchants.title").font(.headline)
            Text("import.merchants.hint").foregroundStyle(.secondary)
            ForEach(items.prefix(20)) { item in
                HStack {
                    Text(item.spelling)
                    Text(verbatim: Formats.current.count(item.count)).foregroundStyle(.secondary)
                    Spacer()
                    if let suggestion = item.suggestion {
                        Button("import.merchants.use \(suggestion)") { onUse(suggestion, item) }
                            .disabled(isWorking)
                    } else {
                        Text("import.merchants.new").foregroundStyle(.secondary)
                    }
                }
                .accessibilityElement(children: .combine)
            }
            if items.count > 20 {
                Text("import.reference.more \(items.count - 20)").font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}
