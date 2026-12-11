import Observation

/// The signed-in person's preferences (`/v1/me/preferences`), shared by the
/// main window and the Settings window. Changes show at once and are put back
/// if the server refuses them.
@MainActor
@Observable
final class PreferencesService {
    @ObservationIgnored private let api: SettingsAPI
    private(set) var preferences = Preferences.defaults
    /// True once the server's answer arrived (the defaults stand in until then).
    private(set) var isLoaded = false
    /// Bumped on every local change, so an older answer doesn't overwrite a newer one.
    @ObservationIgnored private var revision = 0

    init(api: SettingsAPI) {
        self.api = api
    }

    /// Loads them once; later calls do nothing unless `force` is set.
    func load(force: Bool = false) async throws(APIError) {
        guard force || !isLoaded else { return }
        let started = revision
        let loaded = try await api.preferences()
        guard started == revision else { return }
        preferences = loaded
        isLoaded = true
    }

    /// Applies the change at once and sends it; on failure it is put back and the error thrown.
    func update(_ update: PreferencesUpdate) async throws(APIError) {
        let before = preferences
        revision += 1
        let current = revision
        preferences = before.applying(update)
        do throws(APIError) {
            let saved = try await api.updatePreferences(update)
            guard current == revision else { return }
            preferences = saved
            isLoaded = true
        } catch {
            if current == revision { preferences = before }
            throw error
        }
    }
}
