/// Templates, their items, and the month actions that copy and undo them.
/// A protocol so view models can be tested without a server.
protocol TemplatesAPI: Sendable {
    /// Sorted by name, without items.
    func templates() async throws(APIError) -> [TemplateSummary]
    func template(id: String) async throws(APIError) -> Template
    func createTemplate(name: String) async throws(APIError) -> Template
    func renameTemplate(id: String, name: String) async throws(APIError) -> Template
    /// Clears the flag on every other template, so exactly one is the default.
    func setDefaultTemplate(id: String) async throws(APIError) -> Template
    /// Copies the template and its items as "<name> copy"; never the default.
    func duplicateTemplate(id: String) async throws(APIError) -> Template
    /// Entries already copied into months stay. The API keeps it hidden for a
    /// while so it can be restored (Undo).
    func deleteTemplate(id: String) async throws(APIError)
    /// Undo a delete; `restore_expired` once the window has passed.
    func restoreTemplate(id: String) async throws(APIError) -> Template

    func createExpenseItem(templateID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem
    func updateExpenseItem(templateID: String, itemID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem
    func deleteExpenseItem(templateID: String, itemID: String) async throws(APIError)
    func createIncomeItem(templateID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem
    func updateIncomeItem(templateID: String, itemID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem
    func deleteIncomeItem(templateID: String, itemID: String) async throws(APIError)

    /// Copies the items into the month as unconfirmed entries: the ones it
    /// lacks (`addMissing`), or all of them after deleting every entry it has.
    func applyTemplate(month: String, templateID: String, mode: ApplyMode) async throws(APIError) -> TemplateApplyResult
    /// The month's applies, newest first.
    func templateApplies(month: String) async throws(APIError) -> [TemplateApply]
    /// Removes the unconfirmed copies; for a replace that deleted entries, all
    /// its copies, restoring what it deleted. `apply_superseded` after a later apply.
    func undoTemplateApply(id: String) async throws(APIError) -> TemplateUndoResult
}
