/// What a change means, not which way it went (root AGENTS.md §6.11): spending
/// up is worse (orange), down is better (blue). For Saving the meaning flips.
enum ChangeTone: Equatable, Sendable {
    case worse
    case better
    case none

    /// Decides what a change means.
    /// - Parameters:
    ///   - deltaCents: Current minus previous, in integer cents.
    ///   - isSaving: True for Saving, which flips the meaning.
    /// - Returns: `.none` for no change, else `.worse` or `.better`.
    static func of(deltaCents: Int, isSaving: Bool) -> ChangeTone {
        if deltaCents == 0 { return .none }
        return (deltaCents > 0) != isSaving ? .worse : .better
    }
}
