import Foundation

/// One sign-in that has not ended (`Session` in api/openapi.yaml). Only what
/// the `sessions` table stores: no device name, location or IP address.
struct UserSession: Identifiable, Equatable, Sendable {
    var id: String
    var createdAt: Date
    /// 30 days after `createdAt`.
    var endsAt: Date
    var lastUsedAt: Date
    /// The session making the request ("This Mac").
    var isCurrent: Bool
    /// What signed in, as it said at sign-in.
    var client: Client

    enum Client: String, Sendable { case web, mac, unknown }
}
