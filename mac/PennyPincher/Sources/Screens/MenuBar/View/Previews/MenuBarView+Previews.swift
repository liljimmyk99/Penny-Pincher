#if DEBUG
import SwiftUI

#Preview("Menu bar", traits: .dark) {
    MenuBarView(viewModel: PreviewData.menuBar())
}

#Preview("Menu bar · offline", traits: .dark) {
    MenuBarView(viewModel: PreviewData.menuBar(.offline))
}

#Preview("Menu bar · signed out", traits: .dark) {
    MenuBarView(viewModel: PreviewData.menuBar(.signedOut))
}
#endif
