import SwiftUI

/// One label: its name, edited in place (Return saves), how many expenses carry it, and Delete.
struct LabelRow: View {
    let label: SpendingLabel
    let onRename: (String) -> Void
    let onDelete: () -> Void
    @State private var name: String

    /// Starts the field on the label's name.
    /// - Parameters:
    ///   - label: The label.
    ///   - onRename: Saves a new name.
    ///   - onDelete: Asks to delete the label.
    init(label: SpendingLabel, onRename: @escaping (String) -> Void, onDelete: @escaping () -> Void) {
        self.label = label
        self.onRename = onRename
        self.onDelete = onDelete
        _name = State(initialValue: label.name)
    }

    var body: some View {
        HStack {
            TextField("labels.name", text: $name)
                .labelsHidden()
                .textFieldStyle(.plain)
                .onSubmit { onRename(name) }
            Text("labels.expenses \(label.expenseCount)")
                .foregroundStyle(.secondary)
            Button("labels.delete.action \(label.name)", systemImage: "trash", action: onDelete)
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
        }
    }
}
