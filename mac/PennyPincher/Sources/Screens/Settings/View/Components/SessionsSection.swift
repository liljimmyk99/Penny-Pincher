import SwiftUI

/// Settings › Account › Active sessions: what the server stores about each
/// sign-in (no device names, places or IPs).
struct SessionsSection: View {
    let rows: [SessionRow]
    let phase: AccountSettingsViewModel.SessionsPhase
    let error: String?
    let isBusy: Bool
    let hasOthers: Bool
    let onRevoke: (String) -> Void
    let onSignOutOthers: () -> Void
    let onRetry: () -> Void
    let onDismissError: () -> Void

    var body: some View {
        Section {
            if let error {
                NoticeBanner(message: error, isError: true, onDismiss: onDismissError)
            }
            switch phase {
            case .loading:
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity)
            case .failed(let message):
                LoadFailedView(message: message, onRetry: onRetry)
            case .loaded:
                ForEach(rows) { row in
                    SessionRowView(row: row, isBusy: isBusy, onRevoke: onRevoke)
                }
                if !hasOthers {
                    Text("settings.sessions.noOthers")
                        .foregroundStyle(.secondary)
                }
            }
        } header: {
            Text("settings.sessions.title")
        } footer: {
            HStack {
                Text("settings.sessions.footer")
                    .foregroundStyle(.secondary)
                Spacer()
                Button("settings.sessions.signOutOthers", action: onSignOutOthers)
                    .disabled(!hasOthers || isBusy)
            }
        }
    }
}
