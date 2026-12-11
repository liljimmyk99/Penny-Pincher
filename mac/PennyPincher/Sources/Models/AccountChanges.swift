/// The profile fields being changed (`MeUpdate`): nil leaves one as it is,
/// `.some(nil)` clears it.
struct AccountChanges: Equatable, Sendable {
    var displayName: String??
    var email: String??

    var isEmpty: Bool { displayName == nil && email == nil }
}
