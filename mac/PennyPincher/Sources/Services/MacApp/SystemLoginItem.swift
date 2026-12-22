import ServiceManagement

/// The real login item: `SMAppService.mainApp`, which works in the sandbox and
/// needs no helper app. macOS keeps the state, so nothing is stored here.
struct SystemLoginItem: LoginItemService {
    var status: LoginItemStatus {
        switch SMAppService.mainApp.status {
        case .enabled: .enabled
        case .requiresApproval: .requiresApproval
        case .notFound: .unavailable
        case .notRegistered: .disabled
        @unknown default: .disabled
        }
    }

    /// Registers the app with `SMAppService`.
    /// - Throws: The system's error when it refuses.
    func register() throws {
        try SMAppService.mainApp.register()
    }

    /// Unregisters the app with `SMAppService`.
    /// - Throws: The system's error when it refuses.
    func unregister() throws {
        try SMAppService.mainApp.unregister()
    }

    /// Opens System Settings › General › Login Items.
    func openSystemSettings() {
        SMAppService.openSystemSettingsLoginItems()
    }
}
