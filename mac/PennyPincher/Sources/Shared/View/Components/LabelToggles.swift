import SwiftUI

/// A tick per spending label, for a menu.
struct LabelToggles: View {
    let labels: [SpendingLabel]
    let selected: [String]
    let onChange: ([String]) -> Void

    var body: some View {
        ForEach(labels) { label in
            Toggle(label.name, isOn: Binding(
                get: { selected.contains(label.id) },
                set: { on in onChange(on ? selected + [label.id] : selected.filter { $0 != label.id }) }
            ))
        }
    }
}
