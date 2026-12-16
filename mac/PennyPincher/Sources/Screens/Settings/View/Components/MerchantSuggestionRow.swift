import SwiftUI

/// One suggested pair: both names with their entry counts, Merge and Dismiss.
struct MerchantSuggestionRow: View {
    let pair: MerchantSuggestion
    let onMerge: (MerchantSuggestion) -> Void
    let onDismiss: (MerchantSuggestion) -> Void

    var body: some View {
        HStack {
            Text("merchants.suggestions.pair \(pair.first.name) \(MerchantsSettingsViewModel.entriesText(pair.first.entryCount)) \(pair.second.name) \(MerchantsSettingsViewModel.entriesText(pair.second.entryCount))")
                .lineLimit(1)
                .truncationMode(.middle)
            Spacer()
            Button("merchants.suggestions.merge") { onMerge(pair) }
                .accessibilityLabel(Text("merchants.suggestions.merge.label \(pair.first.name) \(pair.second.name)"))
            Button("merchants.suggestions.dismiss") { onDismiss(pair) }
                .accessibilityLabel(Text("merchants.suggestions.dismiss.label \(pair.first.name) \(pair.second.name)"))
        }
    }
}
