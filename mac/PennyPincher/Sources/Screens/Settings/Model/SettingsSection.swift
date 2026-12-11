import Foundation

/// The Settings window's sidebar, in root AGENTS.md §6.15's order.
enum SettingsSection: String, CaseIterable, Identifiable, Hashable, Sendable {
    case account
    case preferences
    case categories
    case merchants
    case templates
    case data
    case layout
    case server

    var id: String { rawValue }

    var title: LocalizedStringResource {
        switch self {
        case .account: "settings.section.account"
        case .preferences: "settings.section.preferences"
        case .categories: "settings.section.categories"
        case .merchants: "settings.section.merchants"
        case .templates: "settings.section.templates"
        case .data: "settings.section.data"
        case .layout: "settings.section.layout"
        case .server: "settings.section.server"
        }
    }

    var symbol: String {
        switch self {
        case .account: "person.crop.circle"
        case .preferences: "textformat"
        case .categories: "tag"
        case .merchants: "storefront"
        case .templates: "doc.on.doc"
        case .data: "externaldrive"
        case .layout: "sidebar.left"
        case .server: "server.rack"
        }
    }

    /// Everything but Server reads the signed-in person's data.
    var needsSignIn: Bool { self != .server }
}
