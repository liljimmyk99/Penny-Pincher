import SwiftUI

/// The live preview of the chosen formats: a date, an amount, a refund and the week start.
struct PreferencesPreviewRow: View {
    let text: String

    var body: some View {
        LabeledContent("preferences.preview.label") {
            Text(verbatim: text)
                .monospacedDigit()
                .fontWeight(.semibold)
                .textSelection(.enabled)
        }
        .accessibilityElement(children: .combine)
    }
}
