import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing
@testable import PennyPincher

@Suite("Server address store")
struct ServerURLStoreTests {
    @Test("Without a saved address the build config stands; a saved one replaces it")
    func merges() {
        let store = ServerURLStore(defaults: makeTestDefaults())
        let info: [String: Any] = ["PPServerURL": "https://built.example.test", "Other": "x"]
        #expect(store.info(merging: info)["PPServerURL"] as? String == "https://built.example.test")

        store.save(URL(string: "https://chosen.example.test")!)
        let merged = store.info(merging: info)
        #expect(merged["PPServerURL"] as? String == "https://chosen.example.test")
        #expect(merged["Other"] as? String == "x")
        #expect(AppConfig.load(from: merged) == .success(AppConfig(serverURL: URL(string: "https://chosen.example.test")!)))
    }
}

@MainActor
@Suite("Preferences service")
struct PreferencesServiceTests {
    @Test("Loads once, applies a change at once and puts it back when refused")
    func loadAndUpdate() async throws {
        let api = FakeLedgerAPI()
        api.with { $0.preferences.currencySymbol = "€" }
        let service = PreferencesService(api: api, publishFormats: { _ in })
        #expect(service.preferences == .defaults)
        try await service.load()
        try await service.load()
        #expect(service.preferences.currencySymbol == "€")
        #expect(api.calls.filter { $0 == "preferences" }.count == 1)

        try await service.update(PreferencesUpdate(navCollapsed: true))
        #expect(service.preferences.navCollapsed)

        api.with { $0.failures["updatePreferences"] = .network() }
        await #expect(throws: APIError.self) { try await service.update(PreferencesUpdate(dateFormat: .iso)) }
        #expect(service.preferences.dateFormat == .mdy)
    }
}

@Suite("JSON null middleware")
struct JSONNullMiddlewareTests {
    @Test("Turns the marker into null and leaves everything else")
    func rewrites() throws {
        let body = try JSONSerialization.data(withJSONObject: ["email": JSONNullMiddleware.marker, "display_name": "Pat"])
        let out = try #require(JSONSerialization.jsonObject(with: JSONNullMiddleware.rewrite(body)) as? [String: Any])
        #expect(out["email"] is NSNull)
        #expect(out["display_name"] as? String == "Pat")

        let plain = Data(#"{"a":1}"#.utf8)
        #expect(JSONNullMiddleware.rewrite(plain) == plain)
    }

    @Test("Content-Length matches the rewritten body, or the request never finishes")
    func contentLength() async throws {
        let body = try JSONSerialization.data(withJSONObject: ["category_id": JSONNullMiddleware.marker])
        var request = HTTPRequest(method: .patch, scheme: "https", authority: "x", path: "/v1/saved-trends/1")
        request.headerFields[.contentLength] = String(body.count)
        let sent = SentLog()
        _ = try await JSONNullMiddleware().intercept(request, body: HTTPBody(body), baseURL: URL(string: "https://x")!,
                                                     operationID: "updateSavedTrend") { request, body, _ in
            let data = try await Data(collecting: body!, upTo: 1024)
            sent.record(request.headerFields[.contentLength], data.count)
            return (HTTPResponse(status: .ok), nil)
        }
        #expect(sent.length == String(sent.count) && sent.count == #"{"category_id":null}"#.utf8.count)
    }
}

private final class SentLog: @unchecked Sendable {
    private(set) var length: String?
    private(set) var count = 0
    /// Keeps what the request was sent with.
    /// - Parameters:
    ///   - length: Its `Content-Length` header, or nil when it had none.
    ///   - count: The body's size in bytes.
    func record(_ length: String?, _ count: Int) { self.length = length; self.count = count }
}

@Suite("API client: settings")
struct APIClientSettingsTests {
    /// A client over scripted answers, with a fixed token.
    /// - Parameter replies: The answers, one per request.
    /// - Returns: The client and its transport.
    private func client(_ replies: [ScriptedTransport.Reply]) -> (APIClient, ScriptedTransport) {
        let transport = ScriptedTransport(replies)
        let tokens = TokenLog()
        let client = APIClient(serverURL: URL(string: "https://spend.example.test")!,
                               token: { tokens.token() }, onSessionError: { _ in }, transport: transport)
        return (client, transport)
    }

    private static let meJSON = #"{"id":"u1","username":"pat","email":null,"display_name":"Pat","role":"member","must_change_password":false}"#
    private static let prefsJSON = #"{"currency_symbol":"€","number_format":"dot_comma","date_format":"dmy","week_start":"monday","landing_month":"last_viewed","last_viewed_month":"2026-10","income_view":"gross","nav_collapsed":true,"open_on":"summary","show_cents":true,"compare_last_month":true,"show_unconfirmed":true}"#

    @Test("PATCH /v1/me sends only the changed fields, with null to clear")
    func updateMe() async throws {
        let (client, transport) = client([.init(status: 200, json: Self.meJSON)])
        let account = try await client.updateMe(AccountChanges(email: .some(nil)))
        #expect(account.displayName == "Pat")
        #expect(account.email == nil)
        #expect(transport.requests[0].method == .patch)
        #expect(transport.requests[0].path == "/v1/me")
        let sent = try #require(transport.bodies[0])
        #expect(String(decoding: sent, as: UTF8.self) == #"{"email":null}"#)
    }

    @Test("Sessions: list, revoke one, revoke the others")
    func sessions() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"items":[{"id":"s1","created_at":"2026-11-01T10:00:00Z","ends_at":"2026-12-01T10:00:00Z","last_used_at":"2026-11-20T08:00:00Z","current":true,"client":"web"}]}"#),
            .init(status: 204, json: nil),
            .init(status: 200, json: #"{"revoked":3}"#),
        ])
        let sessions = try await client.sessions()
        #expect(sessions.map(\.id) == ["s1"])
        #expect(sessions[0].isCurrent)
        #expect(sessions[0].client == .web)
        try await client.revokeSession(id: "s9")
        #expect(transport.requests[1].path == "/v1/sessions/s9")
        #expect(transport.requests[1].method == .delete)
        #expect(try await client.revokeOtherSessions() == 3)
        #expect(transport.requests[2].path == "/v1/sessions?others=true")
    }

    @Test("Preferences decode, and a change sends only its fields")
    func preferences() async throws {
        let (client, transport) = client([.init(status: 200, json: Self.prefsJSON), .init(status: 200, json: Self.prefsJSON)])
        let prefs = try await client.preferences()
        #expect(prefs == Preferences(currencySymbol: "€", numberFormat: .dotComma, dateFormat: .dmy, weekStart: .monday,
                                     landingMonth: .lastViewed, lastViewedMonth: "2026-10", incomeView: .gross, navCollapsed: true,
                                     openOn: .summary, showCents: true, compareLastMonth: true, showUnconfirmed: true))
        _ = try await client.updatePreferences(PreferencesUpdate(lastViewedMonth: .some(nil), navCollapsed: false))
        let sent = try #require(transport.bodies[1])
        #expect(String(decoding: sent, as: UTF8.self) == #"{"last_viewed_month":null,"nav_collapsed":false}"#)
    }

    @Test("Health reads ok and degraded")
    func health() async throws {
        let transport = ScriptedTransport([
            .init(status: 200, json: #"{"status":"ok","version":"1.0.0","uptime_seconds":5}"#),
            .init(status: 503, json: #"{"status":"degraded","version":"1.0.0","uptime_seconds":5}"#),
        ])
        let checker = HealthChecker(transport: transport)
        let url = URL(string: "https://spend.example.test")!
        #expect(try await checker.health(serverURL: url) == ServerHealth(isHealthy: true, version: "1.0.0"))
        #expect(try await checker.health(serverURL: url) == ServerHealth(isHealthy: false, version: "1.0.0"))
        #expect(transport.requests[0].path == "/healthz")
    }
}
