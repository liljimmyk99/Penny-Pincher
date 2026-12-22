import Foundation

/// Calendar dates are `YYYY-MM-DD` strings and months `YYYY-MM` (mac/AGENTS.md:
/// time zones must never shift them). Arithmetic works on the numbers; display
/// names come from a Gregorian calendar pinned to UTC, so a date always shows
/// as the day it is. Matches `web/src/lib/dates.ts`.
enum CalendarDate {
    private static let utc: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .gmt
        return calendar
    }()

    /// Today's local calendar date.
    /// - Parameters:
    ///   - now: The instant to read; now by default.
    ///   - calendar: The calendar and time zone that decide which day it is.
    /// - Returns: `YYYY-MM-DD`.
    static func today(now: Date = .now, calendar: Calendar = .current) -> String {
        string(from: now, calendar: calendar)
    }

    /// The local calendar date of a `Date` (what a `DatePicker` returns).
    /// - Parameters:
    ///   - date: The instant to read.
    ///   - calendar: The calendar and time zone that decide which day it falls on.
    /// - Returns: `YYYY-MM-DD`.
    static func string(from date: Date, calendar: Calendar = .current) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return "\(parts.year ?? 2000)-\(pad(parts.month ?? 1))-\(pad(parts.day ?? 1))"
    }

    /// Noon on that local calendar day, for a `DatePicker`.
    /// - Parameters:
    ///   - string: `YYYY-MM-DD`.
    ///   - calendar: The calendar and time zone the picker uses.
    /// - Returns: The instant, or now when the calendar can't make one. Text that isn't three
    ///   numbers reads as 2000-01-01.
    static func date(from string: String, calendar: Calendar = .current) -> Date {
        let (year, month, day) = parts(string)
        let components = DateComponents(year: year, month: month, day: day, hour: 12)
        return calendar.date(from: components) ?? .now
    }

    /// A real calendar date (rejects 2026-02-30).
    /// - Parameter value: The text to check.
    /// - Returns: True only for `YYYY-MM-DD` with a day the month has.
    static func isValid(_ value: String) -> Bool {
        guard value.wholeMatch(of: /\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/) != nil else { return false }
        let (year, month, day) = parts(value)
        return day <= daysInMonth(year: year, month: month)
    }

    /// Checks for a `YYYY-MM` month.
    /// - Parameter value: The text to check.
    /// - Returns: True for four digits, a dash and a month from 01 to 12.
    static func isMonth(_ value: String) -> Bool {
        value.wholeMatch(of: /\d{4}-(0[1-9]|1[0-2])/) != nil
    }

    /// `"2026-10-03"` → `"2026-10"`.
    /// - Parameter date: `YYYY-MM-DD`; a `YYYY-MM` month comes back unchanged.
    /// - Returns: `YYYY-MM`.
    static func month(of date: String) -> String { String(date.prefix(7)) }

    /// Reads the year of a date or month.
    /// - Parameter dateOrMonth: `YYYY-MM-DD` or `YYYY-MM`.
    /// - Returns: The year, or 2000 when the text doesn't start with four digits.
    static func year(of dateOrMonth: String) -> Int { Int(dateOrMonth.prefix(4)) ?? 2000 }

    /// Counts the days in a month, leap years included.
    /// - Parameters:
    ///   - year: The Gregorian year.
    ///   - month: 1 to 12.
    /// - Returns: 28 to 31.
    static func daysInMonth(year: Int, month: Int) -> Int {
        switch month {
        case 2: (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 ? 29 : 28
        case 4, 6, 9, 11: 30
        default: 31
        }
    }

    /// `"2026-01"` shifted by -1 is `"2025-12"`.
    /// - Parameters:
    ///   - month: `YYYY-MM`.
    ///   - offset: How many months to move; negative goes back.
    /// - Returns: `YYYY-MM`, crossing years as needed.
    static func shiftMonth(_ month: String, by offset: Int) -> String {
        let (year, number, _) = parts(month + "-01")
        let index = year * 12 + (number - 1) + offset
        let shiftedYear = index >= 0 ? index / 12 : (index - 11) / 12
        return "\(shiftedYear)-\(pad(index - shiftedYear * 12 + 1))"
    }

    /// First and last calendar date of a month.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: Both ends as `YYYY-MM-DD`, inclusive.
    static func bounds(of month: String) -> (first: String, last: String) {
        let (year, number, _) = parts(month + "-01")
        return ("\(month)-01", "\(month)-\(pad(daysInMonth(year: year, month: number)))")
    }

    /// Where a new entry lands by default: today in the current month, else the 1st.
    /// - Parameters:
    ///   - month: The `YYYY-MM` month being shown.
    ///   - today: Today as `YYYY-MM-DD`.
    /// - Returns: `YYYY-MM-DD`.
    static func defaultDate(for month: String, today: String) -> String {
        Self.month(of: today) == month ? today : "\(month)-01"
    }

    /// `"2026-03-01"` plus -1 day is `"2026-02-28"`.
    /// - Parameters:
    ///   - date: `YYYY-MM-DD`.
    ///   - days: How many days to move; negative goes back.
    /// - Returns: `YYYY-MM-DD`, or `date` unchanged when it can't be worked out.
    static func addDays(_ date: String, _ days: Int) -> String {
        let (year, month, day) = parts(date)
        guard let start = utc.date(from: DateComponents(year: year, month: month, day: day)),
              let shifted = utc.date(byAdding: .day, value: days, to: start) else { return date }
        return string(from: shifted, calendar: utc)
    }

    /// Whole days from one date to another: `"2026-03-01"` to `"2026-03-04"` is 3.
    /// - Parameters:
    ///   - start: The first date, `YYYY-MM-DD`.
    ///   - end: The second date, `YYYY-MM-DD`.
    /// - Returns: The days between them, negative when `end` is earlier, or 0 when either can't be
    ///   read.
    static func days(from start: String, to end: String) -> Int {
        /// Midnight UTC on a date, so daylight saving never changes the count.
        /// - Parameter date: `YYYY-MM-DD`.
        /// - Returns: The instant, or nil when the calendar can't make one.
        func day(_ date: String) -> Date? {
            let (year, month, day) = parts(date)
            return utc.date(from: DateComponents(year: year, month: month, day: day))
        }
        guard let first = day(start), let last = day(end) else { return 0 }
        return utc.dateComponents([.day], from: first, to: last).day ?? 0
    }

    // MARK: Display

    /// `"2026-10"` → `"October 2026"`.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The month and year in the Mac's language.
    static func monthTitle(_ month: String) -> String {
        format(month + "-01", "MMMMyyyy")
    }

    /// `"2026-10"` → `"October"`.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The full month name in the Mac's language.
    static func monthName(_ month: String) -> String {
        format(month + "-01", "MMMM")
    }

    /// `"2026-10"` → `"Oct"`.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The abbreviated month name in the Mac's language.
    static func shortMonthName(_ month: String) -> String {
        format(month + "-01", "MMM")
    }

    /// `"2026-10-03"` → `"Oct 3"`, `"3 Oct"` or `"10-03"`, in the person's date format (`Formats`).
    /// - Parameter date: `YYYY-MM-DD`.
    /// - Returns: The date without its year.
    static func shortDate(_ date: String) -> String {
        Formats.current.shortDate(date)
    }

    /// Writes a date from a localized template, in UTC so the day never shifts.
    /// - Parameters:
    ///   - date: `YYYY-MM-DD`.
    ///   - template: The `DateFormatter` template, such as "MMMMyyyy".
    /// - Returns: The formatted text, or `date` unchanged when it can't be read.
    private static func format(_ date: String, _ template: String) -> String {
        let (year, month, day) = parts(date)
        guard let value = utc.date(from: DateComponents(year: year, month: month, day: day, hour: 12)) else { return date }
        let formatter = DateFormatter()
        formatter.calendar = utc
        formatter.timeZone = utc.timeZone
        formatter.setLocalizedDateFormatFromTemplate(template)
        return formatter.string(from: value)
    }

    /// Splits a date into its numbers.
    /// - Parameter date: `YYYY-MM-DD`.
    /// - Returns: Year, month and day, or 2000, 1 and 1 when there aren't exactly three numbers.
    private static func parts(_ date: String) -> (Int, Int, Int) {
        let numbers = date.split(separator: "-").compactMap { Int($0) }
        guard numbers.count == 3 else { return (2000, 1, 1) }
        return (numbers[0], numbers[1], numbers[2])
    }

    /// Writes a month or day with at least two digits.
    /// - Parameter value: A non-negative number.
    /// - Returns: The digits, with a leading zero below 10.
    private static func pad(_ value: Int) -> String { value < 10 ? "0\(value)" : "\(value)" }
}
