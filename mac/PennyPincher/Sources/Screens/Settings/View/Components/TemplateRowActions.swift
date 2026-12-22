import SwiftUI

/// Set default (not on the default one), Rename, Duplicate and Delete (at once, with Undo after).
struct TemplateRowActions: View {
    let row: TemplateSettingsRow
    let isBusy: Bool
    let onSetDefault: (String) -> Void
    let onRename: (String) -> Void
    let onDuplicate: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        HStack(spacing: 6) {
            Spacer(minLength: 0)
            if !row.isDefault {
                Button("settings.templates.setDefault", systemImage: "star", action: setDefault)
                    .accessibilityLabel(Text("settings.templates.setDefault.accessibility \(row.name)"))
            }
            Button(String(localized: "settings.templates.rename.accessibility \(row.name)"), systemImage: "pencil",
                   action: rename)
                .labelStyle(.iconOnly)
                .help(Text("settings.templates.rename"))
            Button(String(localized: "settings.templates.duplicate.accessibility \(row.name)"),
                   systemImage: "plus.square.on.square", action: duplicate)
                .labelStyle(.iconOnly)
                .help(Text("templates.duplicate"))
            Button(String(localized: "settings.templates.delete.accessibility \(row.name)"), systemImage: "trash",
                   role: .destructive, action: delete)
                .labelStyle(.iconOnly)
                .help(Text("settings.templates.delete.help"))
        }
        .buttonStyle(.borderless)
        .disabled(isBusy)
    }

    /// Set default: passes the template's id on.
    private func setDefault() { onSetDefault(row.id) }
    /// Rename: passes the template's id on.
    private func rename() { onRename(row.id) }
    /// Duplicate: passes the template's id on.
    private func duplicate() { onDuplicate(row.id) }
    /// Delete: passes the template's id on; it is deleted at once.
    private func delete() { onDelete(row.id) }
}
