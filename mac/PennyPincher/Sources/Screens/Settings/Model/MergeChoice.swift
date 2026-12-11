/// The name a merge keeps: one of the selected merchants' names, or a new one.
enum MergeChoice: Hashable, Sendable {
    case existing(String)
    case newName
}
