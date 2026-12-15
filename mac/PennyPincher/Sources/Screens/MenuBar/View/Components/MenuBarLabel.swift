import SwiftUI

/// The menu bar item: the icon, plus this month's left over once it is known.
struct MenuBarLabel: View {
    let text: String?

    var body: some View {
        if let text {
            HStack {
                Image(systemName: "dollarsign.circle")
                Text(text)
            }
        } else {
            Label("menuBar.title", systemImage: "dollarsign.circle")
                .labelStyle(.iconOnly)
        }
    }
}
