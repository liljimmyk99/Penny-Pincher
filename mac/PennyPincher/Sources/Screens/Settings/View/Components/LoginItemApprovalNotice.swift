import SwiftUI

/// Launch at login is on but switched off in System Settings › Login Items.
struct LoginItemApprovalNotice: View {
    let onOpen: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Label("settings.macApp.launchAtLogin.approval", systemImage: "exclamationmark.triangle.fill")
                .foregroundStyle(.orange)
                .fixedSize(horizontal: false, vertical: true)
            Spacer()
            Button("settings.macApp.launchAtLogin.openLoginItems", action: onOpen)
        }
    }
}
