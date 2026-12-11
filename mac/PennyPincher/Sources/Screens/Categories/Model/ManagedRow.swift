import Foundation

/// A category or income source as its row shows it. `columns` follow the
/// section's headers: entries (all time) then the year-to-date money columns.
struct ManagedRow: Identifiable, Equatable {
    var id: String
    var name: String
    var columns: [String]
    var badges: [RowBadge]
    /// The protected "Other": no rename or delete.
    var isLocked: Bool
    /// Why it is locked, for the lock's tooltip.
    var lockedHelp: LocalizedStringResource?
    /// Keeps its place: no drag or Move Up/Down ("Other" income source).
    var isPinned: Bool
    var canDelete: Bool
    /// Why Delete is unavailable, when it's shown disabled (a source with entries).
    var deleteHelp: LocalizedStringResource?
    var canMoveUp: Bool
    var canMoveDown: Bool
    /// Categories only: the colour swatch (Saving keeps its own colour).
    var swatch: RowSwatch?
}
