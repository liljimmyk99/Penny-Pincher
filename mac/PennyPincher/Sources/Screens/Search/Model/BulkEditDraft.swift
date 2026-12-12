import Foundation

/// The fields of the edit sheet. A field left empty stays as it is; for one
/// entry only fields that differ from its prefilled values are sent.
struct BulkEditDraft: Equatable {
    enum DateMode: String, CaseIterable, Identifiable {
        case unchanged, exact, dayOfMonth
        var id: String { rawValue }
    }

    /// Which entries the sheet edits: expenses, income, or both (only Date and Note apply).
    enum Scope: Equatable { case expenses, income, mixed }

    var scope: Scope
    var categoryID = ""
    var sourceID = ""
    var merchant = ""
    var amount = ""
    var gross = ""
    var grossTaxable = ""
    var net = ""
    var note = ""
    var clearNote = false
    var dateMode = DateMode.unchanged
    var exactDate = ""
    var day = 1
    /// How many entries the sheet edits, and whether they may fall in different months.
    var entryCount = 1
    var maySpanMonths = false
    /// What was prefilled from a single entry; unchanged values are not sent.
    var original: Values?

    struct Values: Equatable {
        var categoryID = "", sourceID = "", merchant = "", amount = "", gross = "", grossTaxable = "", net = "", note = ""
    }

    init(scope: Scope, entryCount: Int = 1, maySpanMonths: Bool = false) {
        self.scope = scope
        self.entryCount = entryCount
        self.maySpanMonths = maySpanMonths
    }

    /// Prefills from one entry (a refund shows the size of its amount).
    init(entry: SearchEntry) {
        self.init(scope: entry.kind == .expense ? .expenses : .income)
        var values = Values()
        values.categoryID = entry.categoryID ?? ""
        values.sourceID = entry.incomeSourceID ?? ""
        values.merchant = entry.merchant ?? ""
        values.amount = entry.amountCents.map { Money.format(abs($0), hideSymbol: true) } ?? ""
        values.gross = entry.grossCents.map { Money.format($0, hideSymbol: true) } ?? ""
        values.grossTaxable = entry.grossTaxableCents.map { Money.format($0, hideSymbol: true) } ?? ""
        values.net = entry.netCents.map { Money.format($0, hideSymbol: true) } ?? ""
        values.note = entry.note
        original = values
        categoryID = values.categoryID; sourceID = values.sourceID; merchant = values.merchant; amount = values.amount
        gross = values.gross; grossTaxable = values.grossTaxable; net = values.net; note = values.note
        exactDate = entry.date
        day = Int(entry.date.suffix(2)) ?? 1
    }

    var allowsFields: Bool { scope != .mixed }

    /// Amount fields that don't parse (an empty field is fine: it stays unchanged).
    var invalidFields: Set<String> {
        var bad = Set<String>()
        func check(_ name: String, _ text: String, positive: Bool) {
            guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { return }
            guard let cents = Money.parse(text), positive ? cents > 0 : cents >= 0 else { bad.insert(name); return }
        }
        if scope == .expenses { check("amount", amount, positive: true) }
        if scope == .income {
            check("gross", gross, positive: false)
            check("grossTaxable", grossTaxable, positive: false)
            check("net", net, positive: false)
        }
        if dateMode == .exact && !CalendarDate.isValid(exactDate) { bad.insert("date") }
        if dateMode == .dayOfMonth && !(1...31).contains(day) { bad.insert("date") }
        return bad
    }

    /// What to send; `isEmpty` when nothing differs.
    var changes: BulkEditChanges {
        var changes = BulkEditChanges()
        switch dateMode {
        case .unchanged: break
        case .exact: changes.date = .exact(exactDate)
        case .dayOfMonth: changes.date = .dayOfMonth(day)
        }
        if clearNote {
            changes.note = ""
        } else if !note.isEmpty, note != original?.note {
            changes.note = note
        }
        guard allowsFields else { return changes }
        let base = original ?? Values()
        func text(_ value: String, _ was: String) -> String? {
            let trimmed = value.trimmingCharacters(in: .whitespaces)
            return trimmed.isEmpty || trimmed == was ? nil : trimmed
        }
        func cents(_ value: String, _ was: String) -> Int? { text(value, was).flatMap { Money.parse($0) } }
        if scope == .expenses {
            changes.categoryID = categoryID.isEmpty || categoryID == base.categoryID ? nil : categoryID
            changes.merchant = text(merchant, base.merchant)
            changes.amountCents = cents(amount, base.amount)
        } else {
            changes.sourceID = sourceID.isEmpty || sourceID == base.sourceID ? nil : sourceID
            changes.grossCents = cents(gross, base.gross)
            changes.grossTaxableCents = cents(grossTaxable, base.grossTaxable)
            changes.netCents = cents(net, base.net)
        }
        return changes
    }

    var canApply: Bool { invalidFields.isEmpty && !changes.isEmpty }

    /// Exact date over entries that may be in different months.
    var showsMultiMonthWarning: Bool { dateMode == .exact && entryCount > 1 && maySpanMonths }
}
