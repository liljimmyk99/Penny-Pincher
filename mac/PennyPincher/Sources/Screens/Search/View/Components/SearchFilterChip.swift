import SwiftUI

/// An active filter; clicking it removes the filter.
struct SearchFilterChip: View {
    let chip: ActiveSearchFilter
    let onRemove: (ActiveSearchFilter) -> Void

    var body: some View {
        Button { onRemove(chip) } label: {
            Label(chip.label, systemImage: "xmark")
                .labelStyle(.titleAndIcon)
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
        .accessibilityLabel(Text("search.filter.remove \(chip.label)"))
    }
}
