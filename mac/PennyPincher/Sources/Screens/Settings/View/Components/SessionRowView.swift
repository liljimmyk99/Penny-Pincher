import SwiftUI

/// One active session: which one, when it signed in and ends, when it was last used.
struct SessionRowView: View {
    let row: SessionRow
    let isBusy: Bool
    let onRevoke: (String) -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(row.title)
                        .fontWeight(.medium)
                    if row.isCurrent {
                        Pill(text: Text("settings.sessions.current"), foreground: .primary, background: Color.brandPrimary.opacity(0.25))
                    }
                }
                Text("settings.sessions.signedIn \(row.signedIn) \(row.ends)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text("settings.sessions.lastUsed \(row.lastUsed)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Button("settings.sessions.signOut", action: revoke)
                .disabled(isBusy)
                .accessibilityLabel(Text("settings.sessions.signOut.accessibility \(row.title) \(row.signedIn)"))
        }
        .accessibilityElement(children: .combine)
    }

    /// Sign out: passes the session's id to `onRevoke`.
    private func revoke() { onRevoke(row.id) }
}
