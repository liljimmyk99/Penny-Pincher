import Foundation
import Synchronization

/// The person's display formats (Settings › Preferences, root AGENTS.md §6.15):
/// one place every amount, count, percent and date is written from. Matches
/// `web/src/lib/format.ts` character for character.
///
/// `Formats.current` is process-wide, set by `PreferencesService` whenever the
/// preferences load or change, so plain functions (`Money.format`, chart
/// labels, view models) read it from any isolation. The main window and the
/// Settings window redraw when it changes. Display only: amounts stay integer
/// cents and dates `YYYY-MM-DD` everywhere else.
struct Formats: Hashable, Sendable {
    var symbol = "$"
    var numberFormat = Preferences.NumberFormat.commaDot
    var dateFormat = Preferences.DateFormat.mdy
    var weekStart = Preferences.WeekStart.sunday
    var showCents = true

    /// What a new user gets, and what shows before the preferences load.
    static let defaults = Formats()

    init(symbol: String = "$", numberFormat: Preferences.NumberFormat = .commaDot,
         dateFormat: Preferences.DateFormat = .mdy, weekStart: Preferences.WeekStart = .sunday,
         showCents: Bool = true) {
        self.symbol = symbol
        self.numberFormat = numberFormat
        self.dateFormat = dateFormat
        self.weekStart = weekStart
        self.showCents = showCents
    }

    init(_ preferences: Preferences) {
        self.init(symbol: preferences.currencySymbol, numberFormat: preferences.numberFormat,
                  dateFormat: preferences.dateFormat, weekStart: preferences.weekStart,
                  showCents: preferences.showCents)
    }

    // MARK: Current

    private static let storage = Mutex(Formats.defaults)

    /// Lets a test use other formats without touching the process-wide value
    /// (Swift Testing runs suites in parallel).
    @TaskLocal static var override: Formats?

    /// The formats every helper reads by default.
    static var current: Formats {
        override ?? storage.withLock { $0 }
    }

    static func setCurrent(_ formats: Formats) {
        storage.withLock { $0 = formats }
    }

    // MARK: Numbers

    /// Typographic minus, matching the +/− change indicators.
    static let minus = "\u{2212}"
    /// The `space_comma` grouping: a narrow no-break space, as on web.
    static let narrowSpace = "\u{202F}"

    /// 1,234.56 · 1.234,56 · 1 234,56.
    var groupSeparator: String {
        switch numberFormat {
        case .commaDot: ","
        case .dotComma: "."
        case .spaceComma: Self.narrowSpace
        }
    }

    var decimalSeparator: String { numberFormat == .commaDot ? "." : "," }

    /// Groups the digits of a non-negative integer: `1234567` → `"1,234,567"`. No floats involved.
    func groupDigits(_ value: UInt) -> String {
        let digits = Array(String(value))
        var out = ""
        for (index, digit) in digits.enumerated() {
            if index > 0 && (digits.count - index) % 3 == 0 { out += groupSeparator }
            out.append(digit)
        }
        return out
    }

    /// A whole count with the person's grouping: `1214` → `"1,214"` (or `"1.214"`, `"1 214"`).
    func count(_ value: Int) -> String {
        (value < 0 ? Self.minus : "") + groupDigits(value.magnitude)
    }

    /// Tenths of a percent with the person's decimal separator: `234` → `"23.4%"` (or `"23,4%"`).
    func percent(tenths: Int) -> String {
        let magnitude = tenths.magnitude
        return "\(tenths < 0 ? Self.minus : "")\(magnitude / 10)\(decimalSeparator)\(magnitude % 10)%"
    }

    // MARK: Dates

    /// A calendar date `YYYY-MM-DD` in full: 12/31/2026, 31/12/2026 or 2026-12-31.
    func date(_ date: String) -> String {
        let (year, month, day) = Self.parts(date)
        switch dateFormat {
        case .mdy: return "\(month)/\(day)/\(year)"
        case .dmy: return "\(day)/\(month)/\(year)"
        case .iso: return "\(year)-\(month)-\(day)"
        }
    }

    /// A calendar date without its year, for lists inside one month: Oct 3, 3 Oct, or 10-03.
    func shortDate(_ date: String) -> String {
        let (_, month, day) = Self.parts(date)
        let name = CalendarDate.shortMonthName(String(date.prefix(7)))
        let dayNumber = Int(day) ?? 1
        switch dateFormat {
        case .mdy: return "\(name) \(dayNumber)"
        case .dmy: return "\(dayNumber) \(name)"
        case .iso: return "\(month)-\(day)"
        }
    }

    /// The local calendar day of an instant, in the date format: "12/31/2026".
    func day(_ instant: Date, calendar: Calendar = .current) -> String {
        date(CalendarDate.string(from: instant, calendar: calendar))
    }

    /// An instant in the viewer's time zone: the date as above, then "3:04 PM".
    func dateTime(_ instant: Date, calendar: Calendar = .current) -> String {
        let parts = calendar.dateComponents([.hour, .minute], from: instant)
        let hours = parts.hour ?? 0
        let minutes = parts.minute ?? 0
        let twelve = hours % 12 == 0 ? 12 : hours % 12
        return "\(day(instant, calendar: calendar)), \(twelve):\(minutes < 10 ? "0" : "")\(minutes) \(hours < 12 ? "AM" : "PM")"
    }

    /// The first column of any week-based view, as `Calendar.firstWeekday` counts it (1 Sunday, 2 Monday).
    var firstWeekday: Int { weekStart == .monday ? 2 : 1 }

    /// The calendar date pickers use: the viewer's own, starting the week on the chosen day.
    func calendar(from base: Calendar = .current) -> Calendar {
        var calendar = base
        calendar.firstWeekday = firstWeekday
        return calendar
    }

    /// A locale whose numeric date order matches the date format, for a native `DatePicker` field.
    var pickerLocale: Locale {
        switch dateFormat {
        case .mdy: Locale(identifier: "en_US")
        case .dmy: Locale(identifier: "en_GB")
        case .iso: Locale(identifier: "sv_SE")
        }
    }

    /// `"2026-10-03"` → `("2026", "10", "03")`, kept as written so leading zeros stay.
    private static func parts(_ date: String) -> (String, String, String) {
        let pieces = date.prefix(10).split(separator: "-").map(String.init)
        guard pieces.count == 3 else { return ("2000", "01", "01") }
        return (pieces[0], pieces[1], pieces[2])
    }
}
