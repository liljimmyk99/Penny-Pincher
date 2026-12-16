import SwiftUI

/// The templates: name (with Default), items, last edited, and the row's actions.
struct TemplatesSettingsTable: View {
    let rows: [TemplateSettingsRow]
    let isBusy: Bool
    let onSetDefault: (String) -> Void
    let onRename: (String) -> Void
    let onDuplicate: (String) -> Void
    let onDelete: (String) -> Void

    var body: some View {
        Table(rows) {
            TableColumn("settings.templates.column.name") { row in
                TemplateNameCell(name: row.name, isDefault: row.isDefault)
            }
            TableColumn("settings.templates.column.items") { row in
                Text(row.itemsText)
                    .monospacedDigit()
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .width(min: 70, ideal: 90, max: 110)
            TableColumn("settings.templates.column.edited") { row in
                Text(row.editedText)
                    .foregroundStyle(.secondary)
            }
            .width(min: 90, ideal: 110, max: 140)
            TableColumn("settings.templates.column.actions") { row in
                TemplateRowActions(row: row, isBusy: isBusy, onSetDefault: onSetDefault, onRename: onRename,
                                   onDuplicate: onDuplicate, onDelete: onDelete)
            }
            .width(min: 195, ideal: 215, max: 245)
        }
    }
}
