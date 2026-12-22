import Foundation

/// The one place integer cents become display strings, and typed text becomes
/// cents (mac/AGENTS.md: money is `Int` cents, never `Double`), in the
/// person's currency symbol and number format (`Formats`, #260). Matches the
/// web app's `web/src/lib/money.ts` character for character.
enum Money {
    /// Typographic minus, matching the +/− change indicators.
    static let minus = Formats.minus

    /// The largest amount any client can show or enter: JavaScript's
    /// `Number.MAX_SAFE_INTEGER`, so the web and Mac apps agree on every value.
    static let maxCents = 9_007_199_254_740_991

    /// `123456` → `"$1,234.56"` (or `"€1.234,56"`), `-500` → `"−$5.00"`.
    /// - Parameters:
    ///   - showPlus: prefix positive amounts with "+" (zero never gets a sign).
    ///   - hideSymbol: omit the currency symbol.
    ///   - formats: formats other than the current ones (the Preferences preview).
    ///   - keepCents: show cents even when the person hides them (editable fields).
    /// - Parameters:
    ///   - cents: Integer cents; negative for a refund.
    ///   - showPlus: prefix positive amounts with "+" (zero never gets a sign).
    ///   - hideSymbol: omit the currency symbol.
    ///   - formats: formats other than the current ones (the Preferences preview).
    ///   - keepCents: show cents even when the person hides them (editable fields).
    /// - Returns: The display text. With cents hidden it is rounded half away from zero.
    static func format(_ cents: Int, showPlus: Bool = false, hideSymbol: Bool = false,
                       keepCents: Bool = false, formats: Formats = .current) -> String {
        let showsCents = keepCents || formats.showCents
        let magnitude = cents.magnitude
        // Without cents, round half away from zero; an amount that rounds to zero gets no sign.
        let whole = showsCents ? magnitude / 100 : (magnitude + 50) / 100
        let fraction = showsCents ? magnitude % 100 : 0
        let sign = whole == 0 && fraction == 0 ? "" : cents < 0 ? minus : (showPlus ? "+" : "")
        let symbol = hideSymbol ? "" : formats.symbol
        let decimals = showsCents ? "\(formats.decimalSeparator)\(fraction < 10 ? "0" : "")\(fraction)" : ""
        return "\(sign)\(symbol)\(formats.groupDigits(whole))\(decimals)"
    }

    /// Parses what someone typed into a money field into cents, without any
    /// floating-point arithmetic: "12", "12.5", "$1,234.56", ".99", "−24.99",
    /// and with a decimal comma "1.234,56" or "1 234,56". Returns nil for
    /// anything else (empty, letters, more than two decimals).
    /// - Parameters:
    ///   - input: The text as typed; surrounding spaces are ignored.
    ///   - formats: The symbol and number format to read it in.
    /// - Returns: Signed integer cents, or nil when it isn't an amount or is above `maxCents`.
    static func parse(_ input: String, formats: Formats = .current) -> Int? {
        var text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if let first = text.first, first == "\u{2212}" || first == "\u{2013}" {
            text = "-" + text.dropFirst()
        }
        text = strippingSymbol(text, formats: formats)
        guard let canonical = canonical(text, formats: formats),
              let match = canonical.wholeMatch(of: /([+-]?)\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?/) else {
            return nil
        }
        let negative = match.output.1 == "-"
        let whole = match.output.2.replacing(",", with: "")
        let fractionText = match.output.3.map(String.init) ?? ""
        if whole.isEmpty && fractionText.isEmpty { return nil }

        guard let wholeValue = whole.isEmpty ? 0 : Int(whole) else { return nil }
        let fraction = Int(fractionText.padding(toLength: 2, withPad: "0", startingAt: 0)) ?? 0
        let (scaled, overflow) = wholeValue.multipliedReportingOverflow(by: 100)
        guard !overflow, scaled <= maxCents - fraction else { return nil }
        let cents = scaled + fraction
        return negative ? -cents : cents
    }

    /// Cents back to an editable field value: `123456` → `"1234.56"` (or `"1234,56"`), `-500` → `"-5.00"`.
    /// - Parameters:
    ///   - cents: Integer cents.
    ///   - formats: The number format, for the decimal separator.
    /// - Returns: The amount with two decimals and an ASCII minus, without symbol or grouping.
    ///   `parse` reads it back.
    static func inputText(_ cents: Int, formats: Formats = .current) -> String {
        let magnitude = cents.magnitude
        let fraction = magnitude % 100
        return "\(cents < 0 ? "-" : "")\(magnitude / 100)\(formats.decimalSeparator)\(fraction < 10 ? "0" : "")\(fraction)"
    }

    /// Drops the person's symbol (any length, e.g. "CA$") or "$" after an
    /// optional sign, so "- $5" and "€5" read as "-5" and "5".
    /// - Parameters:
    ///   - text: The typed text, with any typographic minus already made "-".
    ///   - formats: The formats holding the person's symbol.
    /// - Returns: The text without the first symbol that matches, or unchanged when none does.
    private static func strippingSymbol(_ text: String, formats: Formats) -> String {
        for symbol in [formats.symbol, "$"] where !symbol.isEmpty {
            let signPart = text.prefixMatch(of: /[+-]?\s*/).map { String($0.output) } ?? ""
            let rest = text.dropFirst(signPart.count)
            if rest.hasPrefix(symbol) {
                let sign = signPart.trimmingCharacters(in: .whitespaces)
                return sign + rest.dropFirst(symbol.count).trimmingCharacters(in: .whitespaces)
            }
        }
        return text
    }

    /// Puts typed text into the form the pattern reads: "," groups, "." decimals.
    /// nil when it can't be an amount in this format.
    /// - Parameters:
    ///   - text: The typed text without its currency symbol.
    ///   - formats: The number format it was typed in. A decimal-point format returns the text as
    ///     it is.
    /// - Returns: The text with "," for groups and "." for decimals.
    private static func canonical(_ text: String, formats: Formats) -> String? {
        guard formats.decimalSeparator == "," else { return text }
        // With no comma, a lone point before one or two digits is still read as decimals ("12.5").
        if !text.contains(","), text.wholeMatch(of: /[^.]*\.\d{1,2}/) != nil { return text }
        // Here a comma only ever marks decimals: one at most, with up to two digits after it.
        let commas = text.count { $0 == "," }
        if commas > 1 || (commas == 1 && text.firstMatch(of: /,\d{0,2}$/) == nil) { return nil }
        // Grouping (a point or any space) becomes "," when three digits follow it.
        let characters = Array(text)
        var grouped = ""
        for (index, character) in characters.enumerated() {
            let isSeparator = character == "." || character.isWhitespace
            let next = characters.dropFirst(index + 1).prefix(3)
            if isSeparator && next.count == 3 && next.allSatisfy(\.isASCIIDigit) {
                grouped.append(",")
            } else {
                grouped.append(character)
            }
        }
        return grouped.replacing(/,(\d{0,2})$/) { ".\($0.output.1)" }
    }
}

private extension Character {
    var isASCIIDigit: Bool { isASCII && isNumber }
}
