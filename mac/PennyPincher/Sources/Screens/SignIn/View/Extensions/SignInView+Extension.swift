extension SignInView {
    /// Sign in or Return in the password field: signs in.
    func signIn() {
        Task { await viewModel.signIn() }
    }

    /// Return in the username field: moves the focus on.
    func usernameSubmitted() {
        focus = viewModel.fieldAfterUsername
    }

    /// The screen appeared: focuses the username.
    func focusInitialField() {
        focus = .username
    }
}
