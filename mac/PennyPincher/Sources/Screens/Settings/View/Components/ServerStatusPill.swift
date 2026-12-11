import SwiftUI

/// Connected, Unreachable, or checking.
struct ServerStatusPill: View {
    let status: ServerStatus

    var body: some View {
        Label(String(localized: status.title), systemImage: status.symbol)
            .font(.callout.weight(.medium))
            .foregroundStyle(status.isProblem ? Color.orange : (status.apiVersion == nil ? Color.secondary : Color.income))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(.quaternary, in: .capsule)
            .accessibilityLabel(Text("settings.server.status.accessibility \(String(localized: status.title))"))
    }
}
