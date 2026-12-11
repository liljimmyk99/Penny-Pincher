import SwiftUI

/// Signed out: quick add needs the main window's sign-in first.
struct QuickAddSignedOutView: View {
    var body: some View {
        ContentUnavailableView {
            Label("quickAdd.signedOut.title", systemImage: "person.crop.circle.badge.exclamationmark")
        } description: {
            Text("quickAdd.signedOut.message")
        }
    }
}
