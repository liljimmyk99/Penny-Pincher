import Foundation
import Observation

/// Decides what the main window shows for the session's phase.
@MainActor
@Observable
final class RootViewModel {
    @ObservationIgnored private let setup: AppSetup
    /// One sign-in form per signed-out stretch, so typing survives re-renders
    /// and a later sign-out starts with a clean form.
    @ObservationIgnored private var signIn: SignInViewModel?
    @ObservationIgnored private var changePassword: ChangePasswordViewModel?

    /// Creates the view model.
    /// - Parameter setup: The services and main window, or what is wrong with the config.
    init(setup: AppSetup) {
        self.setup = setup
    }

    var content: RootContent {
        switch setup {
        case .misconfigured(let problem):
            return .setupProblem(problem.description)
        case .ready(let session, let main):
            if case .signedOut = session.phase { return .signedOut(signInViewModel(session)) }
            signIn = nil
            if case .passwordChangeRequired = session.phase { return .changePassword(changePasswordViewModel(session)) }
            changePassword = nil
            switch session.phase {
            case .restoring, .signedOut, .passwordChangeRequired: return .restoring
            case .loadingAccount: return .loadingAccount
            case .accountUnavailable(let message): return .accountUnavailable(message)
            case .signedIn: return .signedIn(main)
            }
        }
    }

    /// Asks for the account again after it couldn't be loaded.
    func retryAccount() {
        session?.retryAccount()
    }

    /// Signs out. Does nothing on the setup screen.
    func signOut() {
        session?.signOut()
    }

    private var session: SessionService? {
        if case .ready(let session, _) = setup { session } else { nil }
    }

    /// The sign-in form, kept while signed out.
    /// - Parameter session: The session it signs in to.
    /// - Returns: The current form, or a new one.
    private func signInViewModel(_ session: SessionService) -> SignInViewModel {
        if let signIn { return signIn }
        let created = SignInViewModel(session: session)
        signIn = created
        return created
    }

    /// The forced change-password form, kept while it is required.
    /// - Parameter session: The session whose password changes.
    /// - Returns: The current form, or a new one.
    private func changePasswordViewModel(_ session: SessionService) -> ChangePasswordViewModel {
        if let changePassword { return changePassword }
        let created = ChangePasswordViewModel(session: session, mode: .forced)
        changePassword = created
        return created
    }
}
