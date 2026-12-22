import Foundation
import Testing
@testable import PennyPincher

/// Same cases as web/src/lib/format.test.ts, so both clients write the same text.
@Suite("Formats")
struct FormatsTests {
    static let narrowSpace = "\u{202F}"

    /// Builds formats from the parts under test, with the app's defaults for the rest.
    /// - Parameters:
    ///   - symbol: The currency symbol.
    ///   - number: The number format.
    ///   - date: The date format.
    ///   - week: The first day of the week.
    /// - Returns: The formats.
    private static func formats(symbol: String = "$", number: Preferences.NumberFormat = .commaDot,
                                date: Preferences.DateFormat = .mdy, week: Preferences.WeekStart = .sunday) -> Formats {
        Formats(symbol: symbol, numberFormat: number, dateFormat: date, weekStart: week)
    }

    @Test("Separators for each number format", arguments: [
        (Preferences.NumberFormat.commaDot, ",", "."),
        (.dotComma, ".", ","),
        (.spaceComma, "\u{202F}", ","),
    ])
    func separators(number: Preferences.NumberFormat, group: String, decimal: String) {
        let formats = Self.formats(number: number)
        #expect(formats.groupSeparator == group)
        #expect(formats.decimalSeparator == decimal)
    }

    @Test("Groups digits and counts", arguments: [
        (Preferences.NumberFormat.commaDot, 1_234_567, "1,234,567"),
        (.dotComma, 1_214, "1.214"),
        (.spaceComma, 1_214, "1\u{202F}214"),
        (.commaDot, 999, "999"),
        (.commaDot, 0, "0"),
        (.dotComma, -1_214, "\u{2212}1.214"),
    ])
    func counts(number: Preferences.NumberFormat, value: Int, expected: String) {
        #expect(Self.formats(number: number).count(value) == expected)
    }

    @Test("Percents in tenths use the decimal separator", arguments: [
        (Preferences.NumberFormat.commaDot, 234, "23.4%"),
        (.dotComma, 234, "23,4%"),
        (.spaceComma, 5, "0,5%"),
        (.commaDot, -15, "\u{2212}1.5%"),
        (.commaDot, 1000, "100.0%"),
    ])
    func percents(number: Preferences.NumberFormat, tenths: Int, expected: String) {
        #expect(Self.formats(number: number).percent(tenths: tenths) == expected)
    }

    @Test("Full and short dates in each date format", arguments: [
        (Preferences.DateFormat.mdy, "12/31/2026", "Dec 31"),
        (.dmy, "31/12/2026", "31 Dec"),
        (.iso, "2026-12-31", "12-31"),
    ])
    func dates(format: Preferences.DateFormat, full: String, short: String) {
        let formats = Self.formats(date: format)
        #expect(formats.date("2026-12-31") == full)
        #expect(formats.shortDate("2026-12-31") == short)
    }

    @Test("Short dates drop the day's leading zero but ISO keeps it", arguments: [
        (Preferences.DateFormat.mdy, "Mar 4"), (.dmy, "4 Mar"), (.iso, "03-04"),
    ])
    func shortDatePadding(format: Preferences.DateFormat, expected: String) {
        #expect(Self.formats(date: format).shortDate("2026-03-04") == expected)
    }

    @Test("Writes an instant in local time with the date format", arguments: [
        (Preferences.DateFormat.dmy, 15, 7, "04/03/2026, 3:07 PM"),
        (.mdy, 0, 5, "03/04/2026, 12:05 AM"),
        (.iso, 12, 30, "2026-03-04, 12:30 PM"),
    ])
    func dateTime(format: Preferences.DateFormat, hour: Int, minute: Int, expected: String) throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try #require(TimeZone(identifier: "America/New_York"))
        let instant = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 4, hour: hour, minute: minute)))
        let formats = Self.formats(date: format)
        #expect(formats.dateTime(instant, calendar: calendar) == expected)
        #expect(formats.day(instant, calendar: calendar) == String(expected.prefix(10)))
    }

    @Test("The week starts on the chosen day", arguments: [
        (Preferences.WeekStart.sunday, 1), (.monday, 2),
    ])
    func weekStart(start: Preferences.WeekStart, firstWeekday: Int) {
        let formats = Self.formats(week: start)
        #expect(formats.firstWeekday == firstWeekday)
        var base = Calendar(identifier: .gregorian)
        base.firstWeekday = 4
        #expect(formats.calendar(from: base).firstWeekday == firstWeekday)
    }

    @Test("Date pickers get a locale in the date format's order", arguments: [
        (Preferences.DateFormat.mdy, "en_US"), (.dmy, "en_GB"), (.iso, "sv_SE"),
    ])
    func pickerLocale(format: Preferences.DateFormat, identifier: String) {
        #expect(Self.formats(date: format).pickerLocale.identifier == identifier)
    }

    @Test("Maps preferences, and the defaults are today's US formats")
    func fromPreferences() {
        let prefs = Preferences(currencySymbol: "£", numberFormat: .dotComma, dateFormat: .iso, weekStart: .monday)
        #expect(Formats(prefs) == Self.formats(symbol: "£", number: .dotComma, date: .iso, week: .monday))
        #expect(Formats(.defaults) == .defaults)
        #expect(Formats.defaults == Self.formats())
    }

    @Test("A task can use other formats without changing them for everyone")
    func override() {
        let euro = Self.formats(symbol: "€", number: .dotComma, date: .dmy)
        Formats.$override.withValue(euro) {
            #expect(Formats.current == euro)
            #expect(Money.format(123_456) == "€1.234,56")
            #expect(CalendarDate.shortDate("2026-10-03") == "3 Oct")
            #expect(TaxRate.format(grossTaxableCents: 100_000, netCents: 76_600) == "23,4%")
            #expect(TrendMeasure.count.format(1_214) == "1.214")
        }
    }
}
