import Foundation

/// The fields of the edit sheet. A field left empty stays as it is; only fields
/// that differ from the prefilled values (a single row) are sent.
struct ImportEditDraft: Equatable {
    enum DateMode: String, CaseIterable, Identifiable {
        case unchanged, exact, dayOfMonth
        var id: String { rawValue }
    }

    /// Which rows the sheet edits: one sheet, or both (only Date and Note apply).
    enum Scope: Equatable { case expenses, income, mixed }

    /// The field Map to… focuses.
    enum Field: Hashable { case category, source, merchant }

    var scope: Scope
    var category = ""
    var source = ""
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
    /// How many rows the sheet edits, and whether they may fall in different months.
    var rowCount = 1
    var maySpanMonths = false
    var focus: Field?
    /// What was prefilled from a single row; unchanged values are not sent.
    var original: Values?

    struct Values: Equatable {
        var category = "", source = "", merchant = "", amount = "", gross = "", grossTaxable = "", net = "", note = ""
    }

    /// Creates an empty draft for several rows; nothing is prefilled.
    /// - Parameters:
    ///   - scope: Which sheets the rows are on.
    ///   - rowCount: How many rows it edits.
    ///   - maySpanMonths: Whether the rows may fall in different months.
    ///   - focus: The field to focus, for Map to….
    init(scope: Scope, rowCount: Int = 1, maySpanMonths: Bool = false, focus: Field? = nil) {
        self.scope = scope
        self.rowCount = rowCount
        self.maySpanMonths = maySpanMonths
        self.focus = focus
    }

    /// Prefills from one row.
    /// Only what differs from the row is sent.
    /// - Parameter row: The row to edit.
    init(row: ImportReviewRow) {
        self.init(scope: row.sheet == .expenses ? .expenses : .income)
        var values = Values()
        values.category = row.category ?? ""
        values.source = row.source ?? ""
        values.merchant = row.merchant ?? ""
        values.amount = row.amountCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
        values.gross = row.grossCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
        values.grossTaxable = row.grossTaxableCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
        values.net = row.netCents.map { Money.format($0, hideSymbol: true, keepCents: true) } ?? ""
        values.note = row.note ?? ""
        original = values
        category = values.category; source = values.source; merchant = values.merchant; amount = values.amount
        gross = values.gross; grossTaxable = values.grossTaxable; net = values.net; note = values.note
        exactDate = row.date ?? ""
        if let date = row.date { day = Int(date.suffix(2)) ?? 1 }
    }

    var allowsRowFields: Bool { scope != .mixed }

    /// Amount fields that don't parse (an empty field is fine: it stays unchanged).
    var invalidFields: Set<String> {
        var bad = Set<String>()
        /// Marks an amount field that can't be sent.
        /// - Parameters:
        ///   - name: The field's name in the result; a zero "amount" is refused too.
        ///   - text: The amount as typed; an empty one is fine.
        ///   - allowNegative: True for an expense amount, where a refund is negative.
        func check(_ name: String, _ text: String, allowNegative: Bool) {
            guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { return }
            guard let cents = Money.parse(text), cents != 0 || name != "amount", allowNegative || cents >= 0 else {
                bad.insert(name); return
            }
        }
        if scope == .expenses { check("amount", amount, allowNegative: true) }
        if scope == .income {
            check("gross", gross, allowNegative: false)
            check("grossTaxable", grossTaxable, allowNegative: false)
            check("net", net, allowNegative: false)
        }
        if dateMode == .exact && !CalendarDate.isValid(exactDate) { bad.insert("date") }
        if dateMode == .dayOfMonth && !(1...31).contains(day) { bad.insert("date") }
        return bad
    }

    /// What to send; `isEmpty` when nothing differs.
    var changes: ImportRowChanges {
        var changes = ImportRowChanges()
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
        guard allowsRowFields else { return changes }
        let base = original ?? Values()
        /// A text field's change.
        /// - Parameters:
        ///   - value: The text in the field.
        ///   - was: What was prefilled.
        /// - Returns: The trimmed text, or nil when it is empty or unchanged.
        func text(_ value: String, _ was: String) -> String? {
            let trimmed = value.trimmingCharacters(in: .whitespaces)
            return trimmed.isEmpty || trimmed == was ? nil : trimmed
        }
        /// An amount field's change.
        /// - Parameters:
        ///   - value: The text in the field.
        ///   - was: What was prefilled.
        /// - Returns: Integer cents, or nil when it is empty, unchanged or not an amount.
        func cents(_ value: String, _ was: String) -> Int? {
            text(value, was).flatMap { Money.parse($0) }
        }
        if scope == .expenses {
            changes.category = text(category, base.category)
            changes.merchant = text(merchant, base.merchant)
            changes.amountCents = cents(amount, base.amount)
        } else {
            changes.source = text(source, base.source)
            changes.grossCents = cents(gross, base.gross)
            changes.grossTaxableCents = cents(grossTaxable, base.grossTaxable)
            changes.netCents = cents(net, base.net)
        }
        return changes
    }

    var canApply: Bool { invalidFields.isEmpty && !changes.isEmpty }

    /// Exact date over rows that may be in different months.
    var showsMultiMonthWarning: Bool { dateMode == .exact && rowCount > 1 && maySpanMonths }
}
