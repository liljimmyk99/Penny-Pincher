#if DEBUG
import SwiftUI

#Preview("Setup problem", traits: .dark) {
    RootView(viewModel: PreviewData.misconfiguredRoot())
}

#Preview("Restoring", traits: .dark) {
    RootView(viewModel: PreviewData.root(.restoring))
}

#Preview("Loading account", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn, answer: .never))
}

#Preview("Server unreachable", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn, answer: .failure(.network())))
}

#Preview("Signed out", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedOut))
}

#Preview("Signed in", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn))
}
#endif
#if DEBUG
import SwiftUI

#Preview("Setup problem", traits: .dark) {
    RootView(viewModel: PreviewData.misconfiguredRoot())
}

#Preview("Restoring", traits: .dark) {
    RootView(viewModel: PreviewData.root(.restoring))
}

#Preview("Loading account", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn, answer: .never))
}

#Preview("Server unreachable", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn, answer: .failure(.network())))
}

#Preview("Signed out", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedOut))
}

#Preview("Signed in", traits: .dark) {
    RootView(viewModel: PreviewData.root(.signedIn))
}

#Preview("Change password required", traits: .dark) {
    RootView(viewModel: PreviewData.root(.passwordChange))
}
#endif
