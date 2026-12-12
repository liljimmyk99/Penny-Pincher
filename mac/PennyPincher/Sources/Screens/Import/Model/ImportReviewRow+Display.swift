import Foundation

extension ImportReviewRow {
    var statusText: String {
        switch status {
        case .ready: String(localized: "import.row.ready")
        case .problem: String(localized: "import.row.problem")
        case .skipped: String(localized: "import.row.skipped")
        }
    }

    /// Edited and Possible duplicate, as words (never colour alone).
    var flagTexts: [String] {
        var flags: [String] = []
        if edited { flags.append(String(localized: "import.row.edited")) }
        if possibleDuplicate { flags.append(String(localized: "import.row.duplicate")) }
        return flags
    }

    var dateText: String { date.map { CalendarDate.shortDate($0) } ?? "—" }

    /// Category for expenses, source for income.
    var labelText: String { (sheet == .expenses ? category : source) ?? "—" }

    /// Expenses show the amount; income shows net, with gross beneath.
    var amountText: String {
        let cents = sheet == .expenses ? amountCents : netCents
        return cents.map { Money.format($0) } ?? "—"
    }

    var grossText: String? { sheet == .income ? grossCents.map { Money.format($0) } : nil }

    var sheetText: String {
        let name = sheet == .expenses ? String(localized: "import.sheet.expenses") : String(localized: "import.sheet.income")
        return String(localized: "import.reference \(name) \(rowNumber)")
    }

    /// The row read out as one sentence for VoiceOver.
    var accessibilityText: String {
        ([sheetText, dateText, labelText, merchant ?? "", amountText, statusText] + flagTexts + issues.map(\.message))
            .filter { !$0.isEmpty }.joined(separator: ", ")
    }
}
