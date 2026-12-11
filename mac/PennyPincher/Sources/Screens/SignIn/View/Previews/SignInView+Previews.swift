#if DEBUG
import SwiftUI

#Preview("Sign in", traits: .dark) {
    SignInView(viewModel: PreviewData.signIn())
        .frame(width: 720, height: 600)
}

#Preview("Sign in · session expired", traits: .dark) {
    SignInView(viewModel: PreviewData.signIn(signedOutBy: "session_expired"))
        .frame(width: 720, height: 680)
}

#Preview("Sign in · wrong password", traits: .dark) {
    let viewModel = PreviewData.signIn(failure: APIError(code: "invalid_credentials", status: 401, message: ""))
    viewModel.username = "alex"
    viewModel.password = "wrong-password"
    return SignInView(viewModel: viewModel)
        .frame(width: 720, height: 680)
        .task { await viewModel.signIn() }
}

#Preview("Sign in · too many attempts", traits: .dark) {
    let viewModel = PreviewData.signIn(failure: APIError(code: "rate_limited", status: 429, message: ""))
    viewModel.username = "alex"
    viewModel.password = "wrong-password"
    return SignInView(viewModel: viewModel)
        .frame(width: 720, height: 680)
        .task { await viewModel.signIn() }
}
#endif
