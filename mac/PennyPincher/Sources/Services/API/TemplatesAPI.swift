/// Templates, their items, and the month actions that copy and undo them.
/// A protocol so view models can be tested without a server.
protocol TemplatesAPI: Sendable {
    /// Sorted by name, without items.
    /// - Returns: The templates, without deleted ones that can still be restored.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func templates() async throws(APIError) -> [TemplateSummary]
    /// One template with its expense and income items.
    /// - Parameter id: The template.
    /// - Returns: The template.
    /// - Throws: `APIError`, with `not_found` when it is gone.
    func template(id: String) async throws(APIError) -> Template
    /// Adds an empty template.
    /// - Parameter name: Its name, unique per user.
    /// - Returns: The new template.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createTemplate(name: String) async throws(APIError) -> Template
    /// Renames a template.
    /// - Parameters:
    ///   - id: The template.
    ///   - name: The new name.
    /// - Returns: The renamed template.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func renameTemplate(id: String, name: String) async throws(APIError) -> Template
    /// Clears the flag on every other template, so exactly one is the default.
    /// - Parameter id: The template to make the default.
    /// - Returns: The updated template.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func setDefaultTemplate(id: String) async throws(APIError) -> Template
    /// Copies the template and its items as "<name> copy"; never the default.
    /// - Parameter id: The template to copy.
    /// - Returns: The copy, with its items.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func duplicateTemplate(id: String) async throws(APIError) -> Template
    /// Entries already copied into months stay. The API keeps it hidden for a
    /// while so it can be restored (Undo).
    /// - Parameter id: The template to delete.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteTemplate(id: String) async throws(APIError)
    /// Undo a delete; `restore_expired` once the window has passed.
    /// - Parameter id: The deleted template.
    /// - Returns: The template, with its items and default flag.
    /// - Throws: `APIError`, with `name_taken` when a new template has its name, or with
    ///   `not_found`.
    func restoreTemplate(id: String) async throws(APIError) -> Template

    /// Adds an expense to a template.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - draft: The item, with its amount in integer cents.
    /// - Returns: The new item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createExpenseItem(templateID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem
    /// Replaces every field of a template's expense. A nil note clears it.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    ///   - draft: The item's new values.
    /// - Returns: The updated item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateExpenseItem(templateID: String, itemID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem
    /// Removes an expense from a template. Entries already copied stay.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteExpenseItem(templateID: String, itemID: String) async throws(APIError)
    /// Adds a paycheck to a template.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - draft: The item, with its amounts in integer cents.
    /// - Returns: The new item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createIncomeItem(templateID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem
    /// Replaces every field of a template's paycheck. A nil note clears it.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    ///   - draft: The item's new values.
    /// - Returns: The updated item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateIncomeItem(templateID: String, itemID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem
    /// Removes a paycheck from a template. Entries already copied stay.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteIncomeItem(templateID: String, itemID: String) async throws(APIError)

    /// Copies the items into the month as unconfirmed entries: the ones it
    /// lacks (`addMissing`), or all of them after deleting every entry it has.
    /// - Parameters:
    ///   - month: `YYYY-MM`.
    ///   - templateID: The template to copy.
    ///   - mode: What happens to entries the month already has.
    /// - Returns: The apply, for Undo, and how many items were skipped and entries deleted.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func applyTemplate(month: String, templateID: String, mode: ApplyMode) async throws(APIError) -> TemplateApplyResult
    /// The month's applies, newest first.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The applies, with what Undo would still do.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func templateApplies(month: String) async throws(APIError) -> [TemplateApply]
    /// Removes the unconfirmed copies; for a replace that deleted entries, all
    /// its copies, restoring what it deleted. `apply_superseded` after a later apply.
    /// - Parameter id: The apply to undo.
    /// - Returns: How many copies were removed and deleted entries restored.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func undoTemplateApply(id: String) async throws(APIError) -> TemplateUndoResult
}
