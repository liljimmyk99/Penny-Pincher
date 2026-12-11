import Foundation

/// Settings › Server's connection pill.
enum ServerStatus: Equatable {
    case unknown
    case checking
    case connected(version: String)
    /// The API answers but its database doesn't.
    case degraded(version: String)
    case unreachable

    var title: LocalizedStringResource {
        switch self {
        case .unknown, .checking: "settings.server.status.checking"
        case .connected: "settings.server.status.connected"
        case .degraded: "settings.server.status.degraded"
        case .unreachable: "settings.server.status.unreachable"
        }
    }

    var symbol: String {
        switch self {
        case .unknown, .checking: "circle.dotted"
        case .connected: "checkmark.circle.fill"
        case .degraded: "exclamationmark.triangle.fill"
        case .unreachable: "xmark.octagon.fill"
        }
    }

    var apiVersion: String? {
        switch self {
        case .connected(let version), .degraded(let version): version
        case .unknown, .checking, .unreachable: nil
        }
    }

    var isProblem: Bool {
        switch self {
        case .degraded, .unreachable: true
        case .unknown, .checking, .connected: false
        }
    }
}
