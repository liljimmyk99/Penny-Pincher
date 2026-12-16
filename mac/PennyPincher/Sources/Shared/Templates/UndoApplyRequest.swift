/// Undoing a replace removes all its copies, so it is confirmed first.
struct UndoApplyRequest: Identifiable, Equatable, Sendable {
    var applyID: String
    var title: String
    var message: String
    var id: String { applyID }
}
