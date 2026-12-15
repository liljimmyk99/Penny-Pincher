import SwiftUI

/// Signed out: no totals until someone signs in from the main window.
struct MenuBarSignedOutView: View {
    var body: some View {
        Text("menuBar.signedOut")
            .foregroundStyle(.secondary)
            // The popover's fixed width would otherwise cut the hint to one line.
            .fixedSize(horizontal: false, vertical: true)
            .padding(16)
    }
}
