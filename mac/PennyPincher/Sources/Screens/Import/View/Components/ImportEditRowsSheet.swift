import SwiftUI

/// Edits one or many rows: a field left empty stays as it is.
struct ImportEditRowsSheet: View {
    @Binding var draft: ImportEditDraft
    let categories: [ExpenseCategory]
    let sources: [IncomeSource]
    let suggestions: [String]
    let createsMerchant: Bool
    let datePreview: String?
    let isWorking: Bool
    let onMerchantTyped: (String) -> Void
    let onApply: () -> Void
    let onCancel: () -> Void
    @FocusState private var focused: ImportEditDraft.Field?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("import.edit.title \(draft.rowCount)").font(.title3.weight(.semibold))
            Text("import.edit.hint").foregroundStyle(.secondary)
            Form {
                if !draft.allowsRowFields {
                    Text("import.edit.mixed").foregroundStyle(.secondary)
                }
                if draft.allowsRowFields && draft.scope == .expenses {
                    Picker("import.edit.category", selection: $draft.category) {
                        Text("import.edit.unchanged").tag("")
                        ForEach(categories) { Text($0.name).tag($0.name) }
                    }
                    .focused($focused, equals: .category)
                    TextField("import.edit.merchant", text: $draft.merchant, prompt: Text("import.edit.unchanged"))
                        .focused($focused, equals: .merchant)
                        .onChange(of: draft.merchant) { _, new in onMerchantTyped(new) }
                    if createsMerchant {
                        Text("import.edit.newMerchant").font(.caption).foregroundStyle(Color.unconfirmed)
                    }
                    ForEach(suggestions, id: \.self) { name in
                        Button(name) { draft.merchant = name }.buttonStyle(.link)
                    }
                    MoneyField(title: "import.edit.amount", text: $draft.amount, invalid: draft.invalidFields.contains("amount"))
                }
                if draft.allowsRowFields && draft.scope == .income {
                    Picker("import.edit.source", selection: $draft.source) {
                        Text("import.edit.unchanged").tag("")
                        ForEach(sources) { Text($0.name).tag($0.name) }
                    }
                    .focused($focused, equals: .source)
                    MoneyField(title: "import.edit.gross", text: $draft.gross, invalid: draft.invalidFields.contains("gross"))
                    MoneyField(title: "import.edit.grossTaxable", text: $draft.grossTaxable,
                               invalid: draft.invalidFields.contains("grossTaxable"))
                    MoneyField(title: "import.edit.net", text: $draft.net, invalid: draft.invalidFields.contains("net"))
                }
                TextField("import.edit.note", text: $draft.note, prompt: Text("import.edit.unchanged"))
                    .disabled(draft.clearNote)
                Toggle("import.edit.clearNote", isOn: $draft.clearNote)
                Picker("import.edit.date", selection: $draft.dateMode) {
                    Text("import.edit.unchanged").tag(ImportEditDraft.DateMode.unchanged)
                    Text("import.edit.exactDate").tag(ImportEditDraft.DateMode.exact)
                    Text("import.edit.dayOfMonth").tag(ImportEditDraft.DateMode.dayOfMonth)
                }
                .pickerStyle(.segmented)
                if draft.dateMode == .exact {
                    DatePicker("import.edit.exactDate", selection: exactDate, displayedComponents: .date)
                        .pickerDateFormat()
                } else if draft.dateMode == .dayOfMonth {
                    Stepper("import.edit.day \(draft.day)", value: $draft.day, in: 1...31)
                }
                if let datePreview {
                    Text(datePreview).font(.caption).foregroundStyle(.secondary)
                }
                if draft.showsMultiMonthWarning {
                    Label("import.edit.multiMonth", systemImage: "exclamationmark.triangle")
                        .font(.caption).foregroundStyle(Color.unconfirmed)
                }
            }
            .formStyle(.grouped)
            HStack {
                Spacer()
                Button("import.edit.cancel", role: .cancel, action: onCancel).keyboardShortcut(.cancelAction)
                Button("import.edit.apply", action: onApply)
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
                    .disabled(!draft.canApply || isWorking)
            }
        }
        .padding(20)
        .frame(width: 460)
        .onAppear { focused = draft.focus }
    }

    private var exactDate: Binding<Date> {
        Binding(
            get: { CalendarDate.isValid(draft.exactDate) ? CalendarDate.date(from: draft.exactDate) : .now },
            set: { draft.exactDate = CalendarDate.string(from: $0) }
        )
    }
}
