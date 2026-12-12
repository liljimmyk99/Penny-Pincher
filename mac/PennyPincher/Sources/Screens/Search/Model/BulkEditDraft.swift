import Foundation

/// The fields of the bulk edit sheet. A field left empty stays as it is (one
/// entry is edited in the month view's editors).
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
    var dateMode: DateMode
    var exactDate = ""
    /// 0 keeps each entry's date.
    var day = 0
    /// How many entries the sheet edits, and whether they may fall in different months.
    var entryCount: Int
    var maySpanMonths: Bool

    init(scope: Scope, entryCount: Int = 1, maySpanMonths: Bool = false) {
        self.scope = scope
        self.entryCount = entryCount
        self.maySpanMonths = maySpanMonths
        dateMode = maySpanMonths ? .dayOfMonth : .unchanged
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
        if dateMode == .dayOfMonth && !(0...31).contains(day) { bad.insert("date") }
        return bad
    }

    /// What to send; `isEmpty` when nothing differs.
    var changes: BulkEditChanges {
        var changes = BulkEditChanges()
        switch dateMode {
        case .unchanged: break
        case .exact: changes.date = .exact(exactDate)
        case .dayOfMonth: changes.date = day > 0 ? .dayOfMonth(day) : nil
        }
        if clearNote {
            changes.note = ""
        } else if !note.isEmpty {
            changes.note = note
        }
        guard allowsFields else { return changes }
        func text(_ value: String) -> String? {
            let trimmed = value.trimmingCharacters(in: .whitespaces)
            return trimmed.isEmpty ? nil : trimmed
        }
        func cents(_ value: String) -> Int? { text(value).flatMap { Money.parse($0) } }
        if scope == .expenses {
            changes.categoryID = categoryID.isEmpty ? nil : categoryID
            changes.merchant = text(merchant)
            changes.amountCents = cents(amount)
        } else {
            changes.sourceID = sourceID.isEmpty ? nil : sourceID
            changes.grossCents = cents(gross)
            changes.grossTaxableCents = cents(grossTaxable)
            changes.netCents = cents(net)
        }
        return changes
    }

    var canApply: Bool { invalidFields.isEmpty && !changes.isEmpty }

    /// Exact date over entries that may be in different months.
    var showsMultiMonthWarning: Bool { dateMode == .exact && entryCount > 1 && maySpanMonths }
}
