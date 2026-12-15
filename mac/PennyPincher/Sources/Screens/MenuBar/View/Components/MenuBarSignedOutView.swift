import SwiftUI

/// Signed out: no totals until someone signs in from the main window.
struct MenuBarSignedOutView: View {
    var body: some View {
        Text("menuBar.signedOut")
            .foregroundStyle(.secondary)
            .padding(16)
    }
}
