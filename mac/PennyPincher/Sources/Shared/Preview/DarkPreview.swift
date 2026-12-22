#if DEBUG
import SwiftUI

/// Previews show the app as it runs: always dark (root AGENTS.md §10, #247).
struct DarkPreview: PreviewModifier {
    /// Shows the preview in the dark appearance.
    /// - Parameters:
    ///   - content: The previewed view.
    ///   - context: Unused; the modifier shares nothing between previews.
    /// - Returns: The view, dark.
    func body(content: Content, context: Void) -> some View {
        content.preferredColorScheme(.dark)
    }
}

extension PreviewTrait where T == Preview.ViewTraits {
    static var dark: Self { .modifier(DarkPreview()) }
}
#endif
