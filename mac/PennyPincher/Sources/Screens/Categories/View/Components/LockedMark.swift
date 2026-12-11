import SwiftUI

/// The lock beside "Other", with why it can't be renamed or deleted.
struct LockedMark: View {
    let help: LocalizedStringResource

    var body: some View {
        Image(systemName: "lock.fill")
            .font(.caption)
            .foregroundStyle(.secondary)
            .help(Text(help))
            .accessibilityLabel(Text(help))
    }
}
