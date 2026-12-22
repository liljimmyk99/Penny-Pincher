import Observation

/// Settings › Layout: "Start with sidebar collapsed" (`nav_collapsed`). It
/// decides how the main window opens; ⌃⌘S still toggles the sidebar per visit.
@MainActor
@Observable
final class LayoutSettingsViewModel {
    @ObservationIgnored private let preferences: PreferencesService
    let accountID: String
    private(set) var errorMessage: String?

    /// Creates the view model.
    /// - Parameters:
    ///   - accountID: The account it belongs to; another account gets a new one.
    ///   - preferences: The account's saved preferences.
    init(accountID: String, preferences: PreferencesService) {
        self.accountID = accountID
        self.preferences = preferences
    }

    var startCollapsed: Bool {
        get { preferences.preferences.navCollapsed }
        set { Task { await setStartCollapsed(newValue) } }
    }

    /// Loads the preferences, showing an error if that fails.
    func load() async {
        do throws(APIError) {
            try await preferences.load()
        } catch {
            errorMessage = error.message
        }
    }

    /// Saves the setting. A refused change is put back with an error.
    /// - Parameter value: Whether the sidebar starts collapsed.
    func setStartCollapsed(_ value: Bool) async {
        errorMessage = nil
        do throws(APIError) {
            try await preferences.update(PreferencesUpdate(navCollapsed: value))
        } catch {
            errorMessage = error.message
        }
    }
}
