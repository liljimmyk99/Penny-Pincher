import SwiftUI

extension View {
    /// Shows a native `DatePicker` in the person's date format and week start
    /// (Settings › Preferences): its locale is one whose numeric order matches
    /// MM/DD/YYYY, DD/MM/YYYY or YYYY-MM-DD.
    func pickerDateFormat() -> some View {
        environment(\.locale, Formats.current.pickerLocale)
            .environment(\.calendar, Formats.current.calendar())
    }
}
