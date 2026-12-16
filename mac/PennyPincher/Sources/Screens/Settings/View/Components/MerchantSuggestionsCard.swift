import SwiftUI

/// Settings › Merchants: pairs that look like the same merchant, each to merge or dismiss.
struct MerchantSuggestionsCard: View {
    let suggestions: [MerchantSuggestion]
    let isDisabled: Bool
    let onMerge: (MerchantSuggestion) -> Void
    let onDismiss: (MerchantSuggestion) -> Void

    private static let rowHeight: CGFloat = 28

    var body: some View {
        GroupBox("merchants.suggestions.title") {
            // The table below keeps its room: about four pairs show, the rest scroll.
            ScrollView {
                VStack(spacing: 0) {
                    ForEach(suggestions) { pair in
                        MerchantSuggestionRow(pair: pair, onMerge: onMerge, onDismiss: onDismiss)
                            .frame(height: Self.rowHeight)
                    }
                }
                .padding(.horizontal, 4)
            }
            .frame(height: Self.rowHeight * CGFloat(min(suggestions.count, 4)))
        }
        .disabled(isDisabled)
    }
}

#if DEBUG
#Preview("Similar names") {
    MerchantSuggestionsCard(suggestions: [
        MerchantSuggestion(first: MerchantSummary(id: "a", name: "Corner Market", entryCount: 41),
                           second: MerchantSummary(id: "b", name: "corner mkt", entryCount: 2)),
    ], isDisabled: false, onMerge: { _ in }, onDismiss: { _ in })
    .padding()
    .frame(width: 560)
}
#endif
