#if DEBUG
import SwiftUI

#Preview("Month", traits: .dark) {
    NavigationStack {
        TransactionsView(viewModel: PreviewData.transactions())
    }
    .frame(width: 1100, height: 760)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        TransactionsView(viewModel: PreviewData.transactions(failing: true))
    }
    .frame(width: 900, height: 500)
}
#endif
