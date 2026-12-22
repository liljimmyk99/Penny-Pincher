import Testing
@testable import PennyPincher

/// Same cases as web/src/lib/money.test.ts, so both clients agree.
@Suite("Money")
struct MoneyTests {
    @Test("Formats cents", arguments: [
        (0, "$0.00"), (5, "$0.05"), (100, "$1.00"), (123_456, "$1,234.56"), (100_000_000, "$1,000,000.00"),
    ])
    func formats(cents: Int, expected: String) {
        #expect(Money.format(cents) == expected)
    }

    @Test("Puts the sign before the symbol for negatives (refunds)")
    func negatives() {
        #expect(Money.format(-500) == "−$5.00")
        #expect(Money.format(-1) == "−$0.01")
    }

    @Test("Without cents, rounds half away from zero; fields keep them", arguments: [
        (149, "$1"), (150, "$2"), (-150, "−$2"), (-49, "$0"), (99_999_950, "$1,000,000"),
    ])
    func hiddenCents(cents: Int, expected: String) {
        let formats = Formats(showCents: false)
        #expect(Money.format(cents, formats: formats) == expected)
        #expect(Money.format(150, keepCents: true, formats: formats) == "$1.50")
        #expect(Money.inputText(150, formats: formats) == "1.50")
    }

    @Test("Never shows a sign for zero")
    func zero() {
        #expect(Money.format(0, showPlus: true) == "$0.00")
    }

    @Test("Supports an explicit plus sign")
    func plusSign() {
        #expect(Money.format(250, showPlus: true) == "+$2.50")
        #expect(Money.format(-250, showPlus: true) == "−$2.50")
    }

    @Test("Can omit the symbol")
    func noSymbol() {
        #expect(Money.format(123_456, hideSymbol: true) == "1,234.56")
    }

    @Test("Is exact for large values")
    func largeValues() {
        #expect(Money.format(Money.maxCents) == "$90,071,992,547,409.91")
        #expect(Money.format(Int.max) == "$92,233,720,368,547,758.07")
        #expect(Money.format(Int.min) == "−$92,233,720,368,547,758.08")
    }

    @Test("Parses typed amounts", arguments: [
        ("12", 1200), ("12.5", 1250), ("12.05", 1205), ("0.01", 1), (".99", 99), ("8.", 800),
        ("$1,234.56", 123_456), ("1234.56", 123_456), ("  42.10 ", 4210), ("-24.99", -2499),
        ("−24.99", -2499), ("-$5", -500), ("+3", 300), ("0", 0),
    ])
    func parses(input: String, expected: Int) {
        #expect(Money.parse(input) == expected)
    }

    @Test("Rejects anything else", arguments: ["", " ", "abc", "1.234", "12,34", "1,2345", "$", "-", ".", "1e3", "12.3.4", "--1"])
    func rejects(input: String) {
        #expect(Money.parse(input) == nil)
    }

    @Test("Never goes through floats")
    func noFloats() {
        #expect(Money.parse("0.29") == 29)
        #expect(Money.parse("1.15") == 115)
        #expect(Money.parse("4.35") == 435)
    }

    @Test("Rejects amounts above the shareable maximum")
    func maximum() {
        #expect(Money.parse("90071992547409.91") == Money.maxCents)
        #expect(Money.parse("90071992547409.92") == nil)
        #expect(Money.parse("99999999999999999999999") == nil)
    }

    @Test("Input text round-trips", arguments: [(0, "0.00"), (5, "0.05"), (123_456, "1234.56"), (-500, "-5.00")])
    func inputText(cents: Int, expected: String) {
        #expect(Money.inputText(cents) == expected)
        #expect(Money.parse(expected) == cents)
    }

    // MARK: Number formats (Settings › Preferences, #260)

    /// Builds formats that differ from the defaults only in number format and symbol.
    /// - Parameters:
    ///   - number: The number format to test.
    ///   - symbol: The currency symbol.
    /// - Returns: The formats.
    private static func formats(_ number: Preferences.NumberFormat, symbol: String = "$") -> Formats {
        Formats(symbol: symbol, numberFormat: number)
    }

    @Test("Formats in each number format", arguments: [
        (Preferences.NumberFormat.commaDot, "$1,234,567.89", "\u{2212}$5.00", "$0.00"),
        (.dotComma, "$1.234.567,89", "\u{2212}$5,00", "$0,00"),
        (.spaceComma, "$1\u{202F}234\u{202F}567,89", "\u{2212}$5,00", "$0,00"),
    ])
    func numberFormats(number: Preferences.NumberFormat, big: String, negative: String, zero: String) {
        let formats = Self.formats(number)
        #expect(Money.format(123_456_789, formats: formats) == big)
        #expect(Money.format(-500, formats: formats) == negative)
        #expect(Money.format(0, formats: formats) == zero)
    }

    @Test("Uses the chosen symbol, signs and hidden symbol")
    func symbol() {
        let formats = Self.formats(.commaDot, symbol: "CA$")
        #expect(Money.format(1250, formats: formats) == "CA$12.50")
        #expect(Money.format(1250, showPlus: true, formats: formats) == "+CA$12.50")
        #expect(Money.format(1250, hideSymbol: true, formats: formats) == "12.50")
        #expect(Money.format(-1250, formats: formats) == "\u{2212}CA$12.50")
    }

    @Test("Parses typed amounts in each number format", arguments: [
        (Preferences.NumberFormat.commaDot, "1,234.56", 123_456),
        (.commaDot, "$12.5", 1250),
        (.commaDot, "€12.5", 1250),
        (.dotComma, "1.234,56", 123_456),
        (.dotComma, "12,5", 1250),
        (.dotComma, "12.50", 1250),
        (.dotComma, "1.234", 123_400),
        (.dotComma, "€ 1.234,56", 123_456),
        (.dotComma, "-€5", -500),
        (.dotComma, ",99", 99),
        (.spaceComma, "1 234,56", 123_456),
        (.spaceComma, "1\u{202F}234,56", 123_456),
        (.spaceComma, "\u{2212}24,99", -2499),
    ])
    func parsesFormats(number: Preferences.NumberFormat, input: String, expected: Int) {
        #expect(Money.parse(input, formats: Self.formats(number, symbol: "€")) == expected)
    }

    @Test("Rejects what isn't an amount in a decimal-comma format", arguments: [
        "12,345", "1,2,3", "abc", "1,234", "", "€",
    ])
    func rejectsDecimalComma(input: String) {
        #expect(Money.parse(input, formats: Self.formats(.dotComma, symbol: "€")) == nil)
    }

    @Test("Input text uses the decimal separator and round-trips", arguments: [
        (Preferences.NumberFormat.commaDot, 123_456, "1234.56"),
        (.dotComma, 123_456, "1234,56"),
        (.spaceComma, -500, "-5,00"),
    ])
    func inputTextFormats(number: Preferences.NumberFormat, cents: Int, expected: String) {
        let formats = Self.formats(number)
        #expect(Money.inputText(cents, formats: formats) == expected)
        #expect(Money.parse(expected, formats: formats) == cents)
    }
}
