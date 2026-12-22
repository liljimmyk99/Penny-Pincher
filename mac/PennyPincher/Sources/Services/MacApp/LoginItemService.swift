import Foundation

/// Where "Launch at login" stands, as macOS reports it.
enum LoginItemStatus: Equatable, Sendable {
    case enabled
    case disabled
    /// Registered, but switched off in System Settings › General › Login Items.
    case requiresApproval
    /// macOS can't find the app to register (for example, run from a build folder).
    case unavailable
}

/// Registers the app to open at login. A protocol so tests never touch the system.
@MainActor
protocol LoginItemService {
    var status: LoginItemStatus { get }
    /// Asks macOS to open the app at login.
    /// - Throws: The system's error when it refuses.
    func register() throws
    /// Stops the app from opening at login.
    /// - Throws: The system's error when it refuses.
    func unregister() throws
    /// System Settings › General › Login Items.
    func openSystemSettings()
}
