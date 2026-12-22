import Foundation

/// The Settings window's sidebar, in root AGENTS.md §6.15's order.
enum SettingsSection: String, CaseIterable, Identifiable, Hashable, Sendable {
    case account
    case preferences
    case shortcuts
    case categories
    case merchants
    case templates
    case data
    case layout
    /// Mac only, kept on this Mac (#262).
    case macApp
    case server

    var id: String { rawValue }

    var title: LocalizedStringResource {
        switch self {
        case .account: "settings.section.account"
        case .preferences: "settings.section.preferences"
        case .shortcuts: "settings.section.shortcuts"
        case .categories: "settings.section.categories"
        case .merchants: "settings.section.merchants"
        case .templates: "settings.section.templates"
        case .data: "settings.section.data"
        case .layout: "settings.section.layout"
        case .macApp: "settings.section.macApp"
        case .server: "settings.section.server"
        }
    }

    var symbol: String {
        switch self {
        case .account: "person.crop.circle"
        case .preferences: "textformat"
        case .shortcuts: "keyboard"
        case .categories: "tag"
        case .merchants: "storefront"
        case .templates: "doc.on.doc"
        case .data: "externaldrive"
        case .layout: "sidebar.left"
        case .macApp: "macwindow"
        case .server: "server.rack"
        }
    }

    /// Server, Mac app and Keyboard shortcuts work signed out; the rest read the signed-in person's data.
    var needsSignIn: Bool { self != .server && self != .macApp && self != .shortcuts }
}
