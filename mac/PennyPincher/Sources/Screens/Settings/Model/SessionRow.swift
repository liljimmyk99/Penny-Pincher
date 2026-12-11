import Foundation

/// One row of Settings › Account › Active sessions, as shown.
struct SessionRow: Identifiable, Equatable {
    var id: String
    var title: String
    var signedIn: String
    var ends: String
    var lastUsed: String
    var isCurrent: Bool
}
