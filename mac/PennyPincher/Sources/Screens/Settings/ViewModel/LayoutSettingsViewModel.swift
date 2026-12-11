import Observation

/// Settings › Layout: "Start with sidebar collapsed" (`nav_collapsed`). It
/// decides how the main window opens; ⌃⌘S still toggles the sidebar per visit.
@MainActor
@Observable
final class LayoutSettingsViewModel {
    @ObservationIgnored private let preferences: PreferencesService
    let accountID: String
    private(set) var errorMessage: String?

    init(accountID: String, preferences: PreferencesService) {
        self.accountID = accountID
        self.preferences = preferences
    }

    var startCollapsed: Bool {
        get { preferences.preferences.navCollapsed }
        set { Task { await setStartCollapsed(newValue) } }
    }

    func load() async {
        do throws(APIError) {
            try await preferences.load()
        } catch {
            errorMessage = error.message
        }
    }

    func setStartCollapsed(_ value: Bool) async {
        errorMessage = nil
        do throws(APIError) {
            try await preferences.update(PreferencesUpdate(navCollapsed: value))
        } catch {
            errorMessage = error.message
        }
    }
}
