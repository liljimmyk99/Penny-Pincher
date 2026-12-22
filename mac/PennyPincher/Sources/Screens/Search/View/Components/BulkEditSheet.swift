import SwiftUI

/// Edits one or many entries: a field left empty stays as it is. Previews through a dry run; Apply waits for it.
struct BulkEditSheet: View {
    @Binding var draft: BulkEditDraft
    let categories: [ExpenseCategory]
    let sources: [IncomeSource]
    let labels: [SpendingLabel]
    let suggestions: [String]
    let createsMerchant: Bool
    let datePreview: String?
    let preview: BulkEditResult?
    let previewLines: [BulkEditPreviewLine]
    let previewError: String?
    let isPreviewing: Bool
    let canApply: Bool
    let onApply: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("search.edit.title \(draft.entryCount)").font(.title3.weight(.semibold))
            Text("search.edit.hint").foregroundStyle(.secondary)
            Form {
                if !draft.allowsFields {
                    Text("search.edit.mixed").foregroundStyle(.secondary)
                }
                if draft.allowsFields && draft.scope == .expenses {
                    Picker("search.edit.category", selection: $draft.categoryID) {
                        Text("search.edit.unchanged").tag("")
                        ForEach(categories) { Text($0.name).tag($0.id) }
                    }
                    TextField("search.edit.merchant", text: $draft.merchant, prompt: Text("search.edit.unchanged"))
                    if createsMerchant {
                        Text("search.edit.newMerchant").font(.caption).foregroundStyle(Color.unconfirmed)
                    }
                    ForEach(suggestions, id: \.self) { name in
                        Button(name) { draft.merchant = name }.buttonStyle(.link)
                    }
                    MoneyField(title: "search.edit.amount", text: $draft.amount, invalid: draft.invalidFields.contains("amount"))
                    if !labels.isEmpty {
                        LabeledContent("labels.bulk.add") {
                            VStack(alignment: .leading) {
                                LabelToggles(labels: labels, selected: draft.addLabelIDs) { draft.addLabelIDs = $0 }
                            }
                        }
                        LabeledContent("labels.bulk.remove") {
                            VStack(alignment: .leading) {
                                LabelToggles(labels: labels, selected: draft.removeLabelIDs) { draft.removeLabelIDs = $0 }
                            }
                        }
                    }
                }
                if draft.allowsFields && draft.scope == .income {
                    Picker("search.edit.source", selection: $draft.sourceID) {
                        Text("search.edit.unchanged").tag("")
                        ForEach(sources) { Text($0.name).tag($0.id) }
                    }
                    MoneyField(title: "search.edit.gross", text: $draft.gross, invalid: draft.invalidFields.contains("gross"))
                    MoneyField(title: "search.edit.grossTaxable", text: $draft.grossTaxable,
                               invalid: draft.invalidFields.contains("grossTaxable"))
                    MoneyField(title: "search.edit.net", text: $draft.net, invalid: draft.invalidFields.contains("net"))
                }
                TextField("search.edit.note", text: $draft.note, prompt: Text("search.edit.unchanged"))
                    .disabled(draft.clearNote)
                Toggle("search.edit.clearNote", isOn: $draft.clearNote)
                Picker("search.edit.date", selection: $draft.dateMode) {
                    Text("search.edit.unchanged").tag(BulkEditDraft.DateMode.unchanged)
                    Text("search.edit.exactDate").tag(BulkEditDraft.DateMode.exact)
                    Text("search.edit.dayOfMonth").tag(BulkEditDraft.DateMode.dayOfMonth)
                }
                .pickerStyle(.segmented)
                if draft.dateMode == .exact {
                    DatePicker("search.edit.exactDate", selection: exactDate, displayedComponents: .date)
                        .pickerDateFormat()
                } else if draft.dateMode == .dayOfMonth {
                    Stepper(value: $draft.day, in: 0...31) {
                        if draft.day == 0 {
                            Text("search.edit.dayUnset")
                        } else {
                            Text("search.edit.day \(draft.day)")
                        }
                    }
                }
                if let datePreview {
                    Text(datePreview).font(.caption).foregroundStyle(.secondary)
                }
                if draft.showsMultiMonthWarning {
                    Label("search.edit.multiMonth", systemImage: "exclamationmark.triangle")
                        .font(.caption).foregroundStyle(Color.unconfirmed)
                }
            }
            .formStyle(.grouped)
            BulkEditPreviewList(draft: draft, preview: preview, lines: previewLines, error: previewError, isPreviewing: isPreviewing)
            HStack {
                Spacer()
                Button("search.edit.cancel", role: .cancel, action: onCancel).keyboardShortcut(.cancelAction)
                Button("search.edit.apply", action: onApply)
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
                    .disabled(!canApply)
            }
        }
        .padding(20)
        .frame(width: 500)
    }

    private var exactDate: Binding<Date> {
        Binding(
            get: { CalendarDate.isValid(draft.exactDate) ? CalendarDate.date(from: draft.exactDate) : .now },
            set: { draft.exactDate = CalendarDate.string(from: $0) }
        )
    }
}
