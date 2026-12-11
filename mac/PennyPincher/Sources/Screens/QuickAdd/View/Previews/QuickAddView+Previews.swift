#if DEBUG
import SwiftUI

#Preview("Quick add", traits: .dark) {
    QuickAddView(viewModel: PreviewData.quickAdd())
}

#Preview("Quick add · offline", traits: .dark) {
    QuickAddView(viewModel: PreviewData.quickAdd(.offline))
}

#Preview("Quick add · signed out", traits: .dark) {
    QuickAddView(viewModel: PreviewData.quickAdd(.signedOut))
}
#endif
