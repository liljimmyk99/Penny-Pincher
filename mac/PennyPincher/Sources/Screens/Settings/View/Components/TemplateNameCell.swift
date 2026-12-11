import SwiftUI

/// A template's name, badged when it is the default.
struct TemplateNameCell: View {
    let name: String
    let isDefault: Bool

    var body: some View {
        HStack(spacing: 6) {
            Text(name)
                .fontWeight(.medium)
                .lineLimit(1)
            if isDefault {
                Pill(text: Text("settings.templates.default"), foreground: .primary,
                     background: Color.brandPrimary.opacity(0.25))
            }
        }
    }
}
