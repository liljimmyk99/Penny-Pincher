import Foundation

/// What each preference choice is called in Settings › Preferences and on Summary.
extension Preferences.NumberFormat {
    /// The sample itself, as on web: "1,234.56", "1.234,56", "1 234,56".
    var title: String { Money.format(123_456, hideSymbol: true, formats: Formats(numberFormat: self)) }
}

extension Preferences.DateFormat {
    var title: LocalizedStringResource {
        switch self {
        case .mdy: "preferences.dateFormat.mdy"
        case .dmy: "preferences.dateFormat.dmy"
        case .iso: "preferences.dateFormat.iso"
        }
    }
}

extension Preferences.WeekStart {
    var title: LocalizedStringResource {
        switch self {
        case .sunday: "preferences.weekStart.sunday"
        case .monday: "preferences.weekStart.monday"
        }
    }
}

extension Preferences.LandingMonth {
    var title: LocalizedStringResource {
        switch self {
        case .current: "preferences.landing.current"
        case .lastViewed: "preferences.landing.lastViewed"
        }
    }
}

extension Preferences.IncomeView {
    var title: LocalizedStringResource {
        switch self {
        case .gross: "preferences.incomeView.gross"
        case .taxable: "preferences.incomeView.taxable"
        case .net: "preferences.incomeView.net"
        }
    }
}

extension Preferences.OpenOn {
    var sidebarItem: SidebarItem {
        switch self {
        case .summary: .summary
        case .transactions: .transactions
        case .trends: .trends
        case .yearly: .yearly
        }
    }

    /// The same names as the sidebar's.
    var title: LocalizedStringResource { sidebarItem.title }
}
