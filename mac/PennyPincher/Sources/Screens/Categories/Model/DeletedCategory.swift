/// A deleted category that can still be restored.
struct DeletedCategory: Equatable {
    let id: String
    let name: String
    /// Entries that moved to Other.
    let movedCount: Int
}
