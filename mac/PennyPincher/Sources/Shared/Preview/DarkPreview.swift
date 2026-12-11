#if DEBUG
import SwiftUI

/// Previews show the app as it runs: always dark (root AGENTS.md §10, #247).
struct DarkPreview: PreviewModifier {
    func body(content: Content, context: Void) -> some View {
        content.preferredColorScheme(.dark)
    }
}

extension PreviewTrait where T == Preview.ViewTraits {
    static var dark: Self { .modifier(DarkPreview()) }
}
#endif
