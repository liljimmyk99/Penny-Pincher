#if DEBUG
import SwiftUI

#Preview("Loaded", traits: .dark) {
    NavigationStack {
        TemplatesView(viewModel: PreviewData.templates())
    }
    .frame(width: 1000, height: 760)
}

#Preview("Load failed", traits: .dark) {
    NavigationStack {
        TemplatesView(viewModel: PreviewData.templates(failing: true))
    }
    .frame(width: 1000, height: 500)
}
#endif
