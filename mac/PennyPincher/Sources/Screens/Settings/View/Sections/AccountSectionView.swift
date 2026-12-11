import SwiftUI

/// Settings › Account: profile, password and sign out, active sessions.
struct AccountSectionView: View {
    @Bindable var viewModel: AccountSettingsViewModel

    var body: some View {
        Form {
            ProfileFormSection(
                username: viewModel.username,
                displayName: $viewModel.displayName,
                email: $viewModel.email,
                error: viewModel.profileError,
                saved: viewModel.profileSaved,
                canSave: viewModel.canSaveProfile,
                onEdited: profileEdited,
                onSave: saveProfile
            )
            Section("settings.account.signIn") {
                LabeledContent("settings.account.password") {
                    Button("account.changePassword", action: openChangePassword)
                }
                LabeledContent("settings.account.thisMac") {
                    Button("account.signOut", role: .destructive, action: signOut)
                }
            }
            SessionsSection(
                rows: viewModel.sessionRows,
                phase: viewModel.sessionsPhase,
                error: viewModel.sessionsError,
                isBusy: viewModel.isRevoking,
                hasOthers: viewModel.hasOtherSessions,
                onRevoke: revoke,
                onSignOutOthers: requestSignOutOthers,
                onRetry: retrySessions,
                onDismissError: dismissSessionsError
            )
        }
        .formStyle(.grouped)
        .task(load)
        .confirmationDialog("settings.sessions.signOutOthers.title", isPresented: $viewModel.confirmsSignOutOthers) {
            Button("settings.sessions.signOutOthers.confirm", role: .destructive, action: signOutOthers)
        } message: {
            Text(viewModel.signOutOthersMessage)
        }
        .sheet(isPresented: $viewModel.showsChangePassword) {
            if let changer = viewModel.passwordChanger {
                ChangePasswordView(viewModel: changer)
            }
        }
    }
}
