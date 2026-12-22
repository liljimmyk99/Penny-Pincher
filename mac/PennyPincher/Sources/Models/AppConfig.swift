import Foundation

/// Deployment settings read from Info.plist, which gets them from
/// `Config/App.xcconfig` and the gitignored `Config/Local.xcconfig`.
/// Checked once at launch; a bad config shows a setup screen instead of the app.
struct AppConfig: Equatable, Sendable {
    /// Serves both the web app and the API (`/v1`, `/healthz`).
    var serverURL: URL

    /// The web admin dashboard. It is web-only; the Mac app links to it.
    var adminURL: URL { serverURL.appending(path: "admin") }

    enum Problem: Error, Equatable, CustomStringConvertible {
        case missing(String)
        case invalidServerURL(String)
        case insecureServerURL(String)

        var description: String {
            switch self {
            case .missing(let key): String(localized: "config.problem.missing \(key)")
            case .invalidServerURL(let value): String(localized: "config.problem.invalidServerURL \(value)")
            case .insecureServerURL(let value): String(localized: "config.problem.insecureServerURL \(value)")
            }
        }
    }

    /// Reads and validates the settings from an Info.plist dictionary.
    /// - Parameter info: The Info.plist values, which hold the server address under `PPServerURL`.
    /// - Returns: The checked settings, or the first problem found, for the setup screen.
    static func load(from info: [String: Any]) -> Result<AppConfig, Problem> {
        Result { () throws(Problem) in try parse(info) }
    }

    /// Does the work of `load(from:)`: reads the server address and checks it.
    /// - Parameter info: The Info.plist values.
    /// - Returns: The checked settings.
    /// - Throws: `Problem` when the address is missing, isn't a URL, or is plain HTTP to another
    ///   machine.
    private static func parse(_ info: [String: Any]) throws(Problem) -> AppConfig {
        /// Reads one setting, trimmed.
        /// - Parameter key: The Info.plist key.
        /// - Returns: The text, or nil when it is absent, empty or an unexpanded `$(VAR)`.
        func value(_ key: String) -> String? {
            let text = (info[key] as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
            // An unexpanded "$(VAR)" means the build setting doesn't exist at all.
            return text.isEmpty || text.hasPrefix("$(") ? nil : text
        }
        /// Reads a setting the app can't run without.
        /// - Parameters:
        ///   - key: The Info.plist key.
        ///   - setting: The xcconfig name to show in the problem.
        /// - Returns: The trimmed text.
        /// - Throws: `Problem.missing` with `setting` when there is no value.
        func required(_ key: String, _ setting: String) throws(Problem) -> String {
            guard let text = value(key) else { throw .missing(setting) }
            return text
        }

        return AppConfig(serverURL: try parseServerURL(try required("PPServerURL", "PP_SERVER_URL")))
    }

    /// Checks an address typed in Settings › Server with the same rules.
    /// - Parameter text: The address as typed; surrounding spaces are ignored.
    /// - Returns: The URL, or why it can't be used.
    static func serverURL(from text: String) -> Result<URL, Problem> {
        Result { () throws(Problem) in try parseServerURL(text.trimmingCharacters(in: .whitespaces)) }
    }

    /// Checks that an address is `https`, or `http` to this Mac, and has a host.
    /// - Parameter text: The address, already trimmed.
    /// - Returns: The URL.
    /// - Throws: `Problem.invalidServerURL` for anything that isn't an HTTP(S) URL with a host,
    ///   `Problem.insecureServerURL` for `http` to another machine.
    private static func parseServerURL(_ text: String) throws(Problem) -> URL {
        guard let url = URL(string: text),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host(), !host.isEmpty
        else { throw .invalidServerURL(text) }
        // HTTPS only (AGENTS.md §8), except a server on this Mac during development.
        if scheme == "http" && !isLoopback(host) { throw .insecureServerURL(text) }
        return url
    }

    /// Tells whether a host is this Mac, the only place plain HTTP is allowed.
    /// - Parameter host: A URL's host, in any case, with or without IPv6 brackets.
    /// - Returns: True for `localhost`, names ending in `.localhost`, `127.0.0.1` and `::1`.
    static func isLoopback(_ host: String) -> Bool {
        let host = host.lowercased()
        return host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "[::1]"
            || host.hasSuffix(".localhost")
    }
}
