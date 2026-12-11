/// A template just deleted, which Undo can bring back while the API allows.
struct DeletedTemplate: Equatable, Sendable {
    var id: String
    var name: String
}
