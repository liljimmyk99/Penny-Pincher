/// Where the menu bar quick add saves: the signed-in account's API, and what
/// to tell the main window after a save. Read fresh on every use, because
/// signing out or changing the server replaces it.
struct QuickAddTarget {
    let accountID: String
    let api: any CategoriesAPI & EntriesAPI
    let onSaved: @MainActor () -> Void
}
