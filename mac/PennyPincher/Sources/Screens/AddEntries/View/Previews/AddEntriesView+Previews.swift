#if DEBUG
import SwiftUI

#Preview("Batch", traits: .dark) {
    NavigationStack {
        AddEntriesView(viewModel: PreviewData.addEntries())
    }
    .frame(width: 1100, height: 760)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        AddEntriesView(viewModel: PreviewData.addEntries(failing: true))
    }
    .frame(width: 900, height: 500)
}
#endif
