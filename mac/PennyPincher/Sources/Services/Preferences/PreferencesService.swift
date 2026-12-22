import Observation

/// The signed-in person's preferences (`/v1/me/preferences`), shared by the
/// main window and the Settings window. Changes show at once and are put back
/// if the server refuses them. Every change of format is handed to
/// `publishFormats` (by default `Formats.setCurrent`), so the shared helpers
/// write amounts and dates the new way, and `formats` changes so the windows redraw.
@MainActor
@Observable
final class PreferencesService {
    @ObservationIgnored private let api: SettingsAPI
    @ObservationIgnored private let publishFormats: @MainActor (Formats) -> Void
    private(set) var preferences = Preferences.defaults {
        didSet {
            let next = Formats(preferences)
            if next != formats { formats = next }
        }
    }
    /// The display formats from `preferences`; the windows redraw when it changes.
    private(set) var formats = Formats.defaults {
        didSet { publishFormats(formats) }
    }
    /// True once the server's answer arrived (the defaults stand in until then).
    private(set) var isLoaded = false
    /// Bumped on every local change, so an older answer doesn't overwrite a newer one.
    @ObservationIgnored private var revision = 0
    /// The load in flight, shared by everyone who asks at the same time (the window and Summary).
    @ObservationIgnored private var loading: Task<Result<Preferences, APIError>, Never>?

    /// Starts from the defaults; nothing loads until `load`.
    /// - Parameters:
    ///   - api: Reads and writes the preferences.
    ///   - publishFormats: Receives the display formats when they load or change. Tests pass a
    ///     closure that does nothing, so they never change the process-wide formats.
    init(api: SettingsAPI, publishFormats: @escaping @MainActor (Formats) -> Void = { Formats.setCurrent($0) }) {
        self.api = api
        self.publishFormats = publishFormats
    }

    /// Loads them once; later calls do nothing unless `force` is set.
    /// Callers at the same time share one request. An answer older than a local change is dropped.
    /// - Parameter force: True asks the server again even when they are loaded.
    /// - Throws: `APIError` when they can't be read; the current values stay.
    func load(force: Bool = false) async throws(APIError) {
        guard force || !isLoaded else { return }
        let started = revision
        let task: Task<Result<Preferences, APIError>, Never>
        if let loading, !force {
            task = loading
        } else {
            let api = api
            task = Task { () -> Result<Preferences, APIError> in
                do throws(APIError) {
                    return .success(try await api.preferences())
                } catch {
                    return .failure(error)
                }
            }
            loading = task
        }
        let result = await task.value
        if loading == task { loading = nil }
        let loaded = try result.get()
        guard started == revision else { return }
        if preferences != loaded { preferences = loaded }
        isLoaded = true
        // Another account's formats may still be current; this one's take over.
        publishFormats(formats)
    }

    /// Applies the change at once and sends it; on failure it is put back and the error thrown.
    /// - Parameter update: The preferences to set; nil ones stay.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func update(_ update: PreferencesUpdate) async throws(APIError) {
        let before = preferences
        revision += 1
        let current = revision
        preferences = before.applying(update)
        do throws(APIError) {
            let saved = try await api.updatePreferences(update)
            guard current == revision else { return }
            if preferences != saved { preferences = saved }
            isLoaded = true
        } catch {
            if current == revision { preferences = before }
            throw error
        }
    }

    /// Saves the month on screen as `last_viewed_month` (Summary's "Last viewed"
    /// landing month). Only once the preferences are known, so the saved month
    /// is read before it is overwritten, and only when it differs. Best effort:
    /// nothing on screen depends on it, so a failure is ignored.
    /// - Parameter month: `YYYY-MM`; anything else is ignored.
    func recordLastViewed(_ month: String) async {
        guard isLoaded, CalendarDate.isMonth(month), preferences.lastViewedMonth != month else { return }
        try? await update(PreferencesUpdate(lastViewedMonth: .some(month)))
    }
}
