import SwiftUI

/// Shown over every section while the server can't be reached (online-only:
/// nothing can be changed until it can).
struct OfflineBanner: View {
    let onRetry: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "wifi.exclamationmark")
                .foregroundStyle(.orange)
                .accessibilityHidden(true)
            Text("settings.offline.message")
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("common.retry", action: onRetry)
        }
        .padding(10)
        .background(.orange.opacity(0.12))
        .accessibilityElement(children: .contain)
        .announced(String(localized: "settings.offline.message"))
    }
}
