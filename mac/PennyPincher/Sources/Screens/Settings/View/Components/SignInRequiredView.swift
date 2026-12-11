import SwiftUI

/// A section that needs an account while nobody is signed in.
struct SignInRequiredView: View {
    var body: some View {
        ContentUnavailableView {
            Label("settings.signedOut.title", systemImage: "person.crop.circle.badge.questionmark")
        } description: {
            Text("settings.signedOut.detail")
        }
    }
}
