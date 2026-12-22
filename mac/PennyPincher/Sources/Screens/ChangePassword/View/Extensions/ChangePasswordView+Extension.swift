extension ChangePasswordView {
    /// The submit button or Return: changes the password.
    func submit() {
        Task { await viewModel.submit() }
    }

    /// The second button: Cancel in the sheet, Sign out on the forced screen.
    func secondary() {
        viewModel.secondary()
    }
}
