/// How many rows "Delete all data" removed (counts only, never amounts).
struct DeleteAllDataResult: Equatable, Sendable {
    var expenses: Int
    var incomeEntries: Int
    var templates: Int
    var merchants: Int
    var savedTrends: Int
    var imports: Int
}
