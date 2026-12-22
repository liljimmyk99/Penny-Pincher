/// Categories and income sources (the Categories & sources screen, and the
/// pickers on every entry form). A protocol so view models can be tested
/// without a server.
protocol CategoriesAPI: Sendable {
    /// Every category, in the user's order.
    /// - Returns: The categories, "Other" included.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categories() async throws(APIError) -> [ExpenseCategory]
    /// How much each category is used.
    /// - Parameter year: The year `yearTotalCents` covers. The entry count and `totalCents` cover
    ///   all time.
    /// - Returns: One zero-filled item per category, in the user's order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categoryStats(year: Int) async throws(APIError) -> [CategoryStats]
    /// Adds a category.
    /// - Parameter name: Its name, unique per user ignoring case.
    /// - Returns: The new category.
    /// - Throws: `APIError` when it is refused (`name_taken` for a name in use) or the server can't
    ///   be reached.
    func createCategory(name: String) async throws(APIError) -> ExpenseCategory
    /// Renames a category.
    /// - Parameters:
    ///   - id: The category; "Other" is refused with `protected_resource`.
    ///   - name: The new name; one in use is refused with `name_taken`.
    /// - Returns: The renamed category.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func renameCategory(id: String, name: String) async throws(APIError) -> ExpenseCategory
    /// `#RRGGBB`, or nil for the automatic colour. Allowed on "Other" too.
    /// - Parameters:
    ///   - id: The category to recolour.
    ///   - color: `#RRGGBB`, or nil to clear it.
    /// - Returns: The updated category.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func recolorCategory(id: String, color: String?) async throws(APIError) -> ExpenseCategory
    /// Moves its expenses and template items to "Other" in the same transaction.
    /// - Parameter id: The category to delete; "Other" is refused with `protected_resource`.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteCategory(id: String) async throws(APIError)
    /// Undo a delete, by the old id (the restored one may differ); `restore_expired` once the
    /// window has passed, `name_taken` if the name is in use again.
    /// - Parameter id: The deleted category's old id.
    /// - Returns: The restored category, with the id it has now.
    /// - Throws: `APIError` with `restore_expired`, `name_taken` or `not_found`, or when the server
    ///   can't be reached.
    func restoreCategory(id: String) async throws(APIError) -> ExpenseCategory
    /// `ids` lists every category once, "Other" included.
    /// - Parameter ids: Every category id, in the new order.
    /// - Returns: The categories in that order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func reorderCategories(ids: [String]) async throws(APIError) -> [ExpenseCategory]

    /// Every spending label, oldest first.
    /// - Returns: The labels, each with how many expenses carry it.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func labels() async throws(APIError) -> [SpendingLabel]
    /// Adds a label.
    /// - Parameter name: Its name, unique per user ignoring case.
    /// - Returns: The new label.
    /// - Throws: `APIError` with `name_taken`, or when the server can't be reached.
    func createLabel(name: String) async throws(APIError) -> SpendingLabel
    /// Renames a label.
    /// - Parameters:
    ///   - id: The label.
    ///   - name: The new name.
    /// - Returns: The renamed label.
    /// - Throws: `APIError` with `name_taken`, or when the server can't be reached.
    func renameLabel(id: String, name: String) async throws(APIError) -> SpendingLabel
    /// Deletes a label. Its expenses stay.
    /// - Parameter id: The label.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteLabel(id: String) async throws(APIError)
    /// Every income source, in the user's order.
    /// - Returns: The sources, "Other" included.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func incomeSources() async throws(APIError) -> [IncomeSource]
    /// How much each income source is used.
    /// - Parameter year: The year the cent totals cover. The entry count covers all time.
    /// - Returns: One zero-filled item per source, in the user's order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func incomeSourceStats(year: Int) async throws(APIError) -> [IncomeSourceStats]
    /// Adds an income source.
    /// - Parameter name: Its name, unique per user ignoring case.
    /// - Returns: The new source.
    /// - Throws: `APIError` when it is refused (`name_taken` for a name in use) or the server can't
    ///   be reached.
    func createIncomeSource(name: String) async throws(APIError) -> IncomeSource
    /// Renames an income source. Its entries show the new name.
    /// - Parameters:
    ///   - id: The source; "Other" is refused with `protected_resource`.
    ///   - name: The new name.
    /// - Returns: The renamed source.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func renameIncomeSource(id: String, name: String) async throws(APIError) -> IncomeSource
    /// Only for a source with no entries; its template items move to "Other".
    /// - Parameter id: The source to delete; "Other" is refused.
    /// - Throws: `APIError` with `source_has_entries` when it has entries, `protected_resource` for
    ///   "Other", or when the server can't be reached.
    func deleteIncomeSource(id: String) async throws(APIError)
    /// Saves a new order for the income sources.
    /// - Parameter ids: Every source id exactly once, in the new order.
    /// - Returns: The sources in that order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func reorderIncomeSources(ids: [String]) async throws(APIError) -> [IncomeSource]
}
