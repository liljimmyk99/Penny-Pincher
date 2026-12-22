import SwiftUI

/// One category or income source: drag handle, colour (categories), name (or
/// the rename field), badges, the section's columns and its actions. "Other"
/// shows a lock with why; the "Other" income source also keeps its place.
struct ManagedRowView: View {
    let row: ManagedRow
    let isRenaming: Bool
    @Binding var renameText: String
    let renameError: String?
    var renameFocused: FocusState<Bool>.Binding
    var colorLabel = ""
    var colorPickerPresented: Binding<Bool> = .constant(false)
    var onOpenColor: (String) -> Void = { _ in }
    var onPickColor: (String, String?) -> Void = { _, _ in }
    let onRename: (String) -> Void
    let onDelete: (String) -> Void
    let onMoveUp: (String) -> Void
    let onMoveDown: (String) -> Void
    let onCommitRename: () -> Void
    let onCancelRename: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: row.isPinned ? "pin.fill" : "line.3.horizontal")
                .foregroundStyle(.tertiary)
                .frame(width: 16)
                .accessibilityHidden(true)
            if let swatch = row.swatch {
                CategoryColorButton(swatch: swatch, label: colorLabel, isPresented: colorPickerPresented,
                                    onOpen: openColor, onPick: pickColor)
            }
            if isRenaming {
                RenameField(text: $renameText, error: renameError, focused: renameFocused,
                            onCommit: onCommitRename, onCancel: onCancelRename)
            } else {
                Text(row.name)
                    .lineLimit(1)
            }
            if let help = row.lockedHelp {
                LockedMark(help: help)
            }
            ForEach(row.badges, id: \.self) { badge in
                RowBadgeView(badge: badge)
            }
            Spacer(minLength: 8)
            ForEach(Array(row.columns.enumerated()), id: \.offset) { column in
                Text(column.element)
                    .monospacedDigit()
                    .frame(width: ManageColumns.width, alignment: .trailing)
            }
            ManagedRowActions(row: row, onRename: onRename, onDelete: onDelete)
        }
        .padding(.vertical, 2)
        .contextMenu {
            ManagedRowMenu(row: row, onRename: onRename, onDelete: onDelete, onMoveUp: onMoveUp, onMoveDown: onMoveDown)
        }
        .accessibilityElement(children: .contain)
        .accessibilityActions {
            ManagedRowMenu(row: row, onRename: onRename, onDelete: onDelete, onMoveUp: onMoveUp, onMoveDown: onMoveDown)
        }
    }

    /// Click on the swatch: opens this row's palette.
    private func openColor() { onOpenColor(row.id) }
    /// A colour was picked: passes it on with this row's id.
    /// - Parameter hex: `#RRGGBB`, or nil for automatic.
    private func pickColor(_ hex: String?) { onPickColor(row.id, hex) }
}
