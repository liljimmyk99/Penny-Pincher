import Foundation

/// The server address chosen in Settings › Server, kept in UserDefaults (a
/// per-Mac setting). Without one, the app uses `PP_SERVER_URL` from the build
/// config (Info.plist `PPServerURL`).
struct ServerURLStore: Sendable {
    static let key = "serverURL"
    static let infoKey = "PPServerURL"

    nonisolated(unsafe) let defaults: UserDefaults

    /// Creates the store.
    /// - Parameter defaults: Where the address is kept; tests pass their own.
    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    var savedURL: URL? {
        defaults.string(forKey: Self.key).flatMap(URL.init(string:))
    }

    /// Keeps a new address for this and later launches.
    /// - Parameter url: The address, already checked by `AppConfig`'s rules.
    func save(_ url: URL) {
        defaults.set(url.absoluteString, forKey: Self.key)
    }

    /// The Info.plist values with the saved address in place of the built-in one.
    /// - Parameter info: The app's Info.plist values.
    /// - Returns: The merged values, or `info` unchanged when no address is saved.
    func info(merging info: [String: Any]) -> [String: Any] {
        guard let savedURL else { return info }
        var merged = info
        merged[Self.infoKey] = savedURL.absoluteString
        return merged
    }
}
