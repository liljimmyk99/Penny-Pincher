#if DEBUG
import SwiftUI

#Preview("Results", traits: .dark) {
    NavigationStack { SearchView(viewModel: PreviewData.search()) }.frame(width: 1000, height: 600)
}

#Preview("Edit sheet", traits: .dark) {
    BulkEditSheet(
        draft: .constant(BulkEditDraft(scope: .expenses, entryCount: 2)), categories: [], sources: [], suggestions: [],
        createsMerchant: true, datePreview: nil, preview: nil, previewLines: [], previewError: nil, isPreviewing: false,
        canApply: false, onMerchantTyped: { _ in }, onApply: {}, onCancel: {}
    )
}

#Preview("History", traits: .dark) {
    EditHistoryPopover(history: PreviewSearch.history, canUndo: true, canRedo: false, onUndo: {}, onRedo: {})
}

#Preview("Applied", traits: .dark) {
    AppliedEditBanner(message: "Updated 2 entries.", canUndo: true, onUndo: {}, onDismiss: {}).frame(width: 600).padding()
}
#endif
