#if DEBUG
import SwiftUI

#Preview("Member", traits: .dark) {
    MainView(viewModel: PreviewData.main(PreviewData.member))
        .frame(width: 1000, height: 640)
}

#Preview("Admin", traits: .dark) {
    MainView(viewModel: PreviewData.main(PreviewData.admin))
        .frame(width: 1000, height: 640)
}
#endif
