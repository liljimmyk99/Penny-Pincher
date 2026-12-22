import Observation

/// Which Settings section shows, and requests from the main window to open the
/// Settings window at one (Summary's "Check your categories" step).
@MainActor
@Observable
final class SettingsNavigator {
    var section: SettingsSection = .account
    /// Bumped by `open(_:)`; the main window opens the Settings window when it changes.
    private(set) var openRequests = 0

    /// Selects a section and asks the main window to open the Settings window.
    /// - Parameter section: The section to show.
    func open(_ section: SettingsSection) {
        self.section = section
        openRequests += 1
    }
}
