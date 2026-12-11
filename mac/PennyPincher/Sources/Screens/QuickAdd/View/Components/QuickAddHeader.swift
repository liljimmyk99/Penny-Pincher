import SwiftUI

/// "Quick add" with the app's mark.
struct QuickAddHeader: View {
    var body: some View {
        Label("quickAdd.title", systemImage: "plus.circle.fill")
            .font(.headline)
            .symbolRenderingMode(.hierarchical)
    }
}
