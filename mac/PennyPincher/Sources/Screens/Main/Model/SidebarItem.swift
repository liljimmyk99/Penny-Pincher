import Foundation

/// The sidebar, in the order mac/AGENTS.md fixes. Categories & sources is a
/// section of the Settings window (#247), so it has no item here.
enum SidebarItem: String, CaseIterable, Identifiable, Hashable {
    case summary
    case addEntries
    case transactions
    case search
    case yearly
    case trends
    case templates
    case importData

    var id: String { rawValue }

    var title: LocalizedStringResource {
        switch self {
        case .summary: "sidebar.summary"
        case .addEntries: "sidebar.addEntries"
        case .transactions: "sidebar.transactions"
        case .search: "sidebar.search"
        case .yearly: "sidebar.yearly"
        case .trends: "sidebar.trends"
        case .templates: "sidebar.templates"
        case .importData: "sidebar.import"
        }
    }

    var symbol: String {
        switch self {
        case .summary: "square.grid.2x2"
        case .addEntries: "plus.circle"
        case .transactions: "list.bullet"
        case .search: "magnifyingglass"
        case .yearly: "calendar"
        case .trends: "chart.bar"
        case .templates: "doc.on.doc"
        case .importData: "square.and.arrow.down"
        }
    }
}
