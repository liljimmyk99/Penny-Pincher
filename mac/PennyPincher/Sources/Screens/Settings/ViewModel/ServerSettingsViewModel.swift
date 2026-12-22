import Foundation
import Observation

/// Settings › Server: the server address (only the Mac app can change it;
/// changing it signs out), connection status and the app and API versions.
@MainActor
@Observable
final class ServerSettingsViewModel {
    @ObservationIgnored private let health: HealthChecking
    /// Signs out and switches the app to the new server (`AppContainer.changeServer`).
    @ObservationIgnored var onChange: @MainActor (URL) async -> Void
    /// The server in use; nil when the build config has none.
    private(set) var serverURL: URL?
    var address: String
    private(set) var addressError: String?
    private(set) var status = ServerStatus.unknown
    private(set) var isSaving = false
    var confirmsChange = false
    /// The address being switched to, once it passed the checks.
    private(set) var pendingURL: URL?
    let appVersion: String

    /// Creates the view model; the server isn't checked until `check()`.
    /// - Parameters:
    ///   - serverURL: The server in use, or nil when the build config has none.
    ///   - health: Asks a server for its status.
    ///   - appVersion: The app's version text.
    ///   - onChange: Signs out and switches the app to a new server.
    init(serverURL: URL?, health: HealthChecking, appVersion: String,
         onChange: @escaping @MainActor (URL) async -> Void = { _ in }) {
        self.serverURL = serverURL
        self.health = health
        self.appVersion = appVersion
        self.onChange = onChange
        address = serverURL?.absoluteString ?? ""
    }

    /// `0.1.0 (42)` from the bundle, or "dev".
    /// - Parameter bundle: The app's bundle.
    /// - Returns: The version, with the build number when it differs.
    static func appVersion(bundle: Bundle = .main) -> String {
        let info = bundle.infoDictionary ?? [:]
        guard let version = info["CFBundleShortVersionString"] as? String, !version.isEmpty else {
            return String(localized: "settings.server.devVersion")
        }
        if let build = info["CFBundleVersion"] as? String, !build.isEmpty, build != version {
            return "\(version) (\(build))"
        }
        return version
    }

    var apiVersion: String { status.apiVersion ?? "—" }
    var isOffline: Bool { status == .unreachable }
    var isChecking: Bool { status == .checking }

    var hasChanges: Bool {
        address.trimmingCharacters(in: .whitespaces) != (serverURL?.absoluteString ?? "")
    }

    var canSave: Bool { hasChanges && !isSaving }

    var confirmMessage: String {
        String(localized: "settings.server.confirm.message \(pendingURL?.absoluteString ?? "")")
    }

    /// Checks the server in use.
    func check() async {
        guard let serverURL else {
            status = .unreachable
            return
        }
        status = .checking
        status = await Self.status(of: serverURL, health: health)
    }

    /// Test connection: the typed address when it is valid, else the one in use.
    func testConnection() async {
        addressError = nil
        guard hasChanges else { return await check() }
        switch AppConfig.serverURL(from: address) {
        case .failure(let problem):
            addressError = Self.message(for: problem)
        case .success(let url):
            status = .checking
            status = await Self.status(of: url, health: health)
        }
    }

    /// Clears the address error once the field is edited.
    func addressEdited() {
        addressError = nil
    }

    /// Save: validates, then asks before signing out.
    func requestSave() {
        addressError = nil
        guard hasChanges else { return }
        switch AppConfig.serverURL(from: address) {
        case .failure(let problem):
            addressError = Self.message(for: problem)
        case .success(let url):
            pendingURL = url
            confirmsChange = true
        }
    }

    /// Signs out and switches to the confirmed address, then checks the new server.
    func confirmSave() async {
        guard let url = pendingURL else { return }
        isSaving = true
        defer { isSaving = false }
        await onChange(url)
        serverURL = url
        address = url.absoluteString
        pendingURL = nil
        await check()
    }

    /// Drops the new address; the typed one stays in the field.
    func cancelChange() {
        pendingURL = nil
    }

    /// Puts the address in use back in the field.
    func revert() {
        address = serverURL?.absoluteString ?? ""
        addressError = nil
    }

    /// Asks a server how it is.
    /// - Parameters:
    ///   - url: The server.
    ///   - health: Asks it.
    /// - Returns: Connected or degraded with the API's version, or unreachable when it didn't
    ///   answer.
    private static func status(of url: URL, health: HealthChecking) async -> ServerStatus {
        do throws(APIError) {
            let answer = try await health.health(serverURL: url)
            return answer.isHealthy ? .connected(version: answer.version) : .degraded(version: answer.version)
        } catch {
            return .unreachable
        }
    }

    /// Words an address problem.
    /// - Parameter problem: Why the address can't be used.
    /// - Returns: The localized message.
    private static func message(for problem: AppConfig.Problem) -> String {
        switch problem {
        case .missing, .invalidServerURL: String(localized: "settings.server.error.invalid")
        case .insecureServerURL: String(localized: "settings.server.error.insecure")
        }
    }
}
