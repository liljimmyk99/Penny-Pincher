extension APIClient: TemplatesAPI {
    /// Lists the templates, without items.
    /// - Returns: The templates, sorted by name.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func templates() async throws(APIError) -> [TemplateSummary] {
        try await perform { try await client.listTemplates().ok.body.json.items.map(TemplateSummary.init) }
    }

    /// Reads a template with its items.
    /// - Parameter id: The template.
    /// - Returns: The template.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func template(id: String) async throws(APIError) -> Template {
        try await perform { Template(try await client.getTemplate(path: .init(id: id)).ok.body.json) }
    }

    /// Creates an empty template.
    /// - Parameter name: Its name, unique per user.
    /// - Returns: The new template.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createTemplate(name: String) async throws(APIError) -> Template {
        try await perform { Template(try await client.createTemplate(body: .json(.init(name: name))).created.body.json) }
    }

    /// Renames a template.
    /// - Parameters:
    ///   - id: The template.
    ///   - name: The new name.
    /// - Returns: The renamed template.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func renameTemplate(id: String, name: String) async throws(APIError) -> Template {
        try await perform {
            Template(try await client.renameTemplate(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    /// Makes a template the default, through the rename route.
    /// - Parameter id: The template.
    /// - Returns: The updated template.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func setDefaultTemplate(id: String) async throws(APIError) -> Template {
        try await perform {
            Template(try await client.renameTemplate(path: .init(id: id), body: .json(.init(isDefault: true))).ok.body.json)
        }
    }

    /// Copies a template with its items.
    /// - Parameter id: The template to copy.
    /// - Returns: The copy.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func duplicateTemplate(id: String) async throws(APIError) -> Template {
        try await perform { Template(try await client.duplicateTemplate(path: .init(id: id)).created.body.json) }
    }

    /// Deletes a template; the server keeps it for 10 minutes for Undo.
    /// - Parameter id: The template.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteTemplate(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteTemplate(path: .init(id: id)).noContent }
    }

    /// Undoes a template delete.
    /// - Parameter id: The deleted template.
    /// - Returns: The template, with its items.
    /// - Throws: `APIError`, with `restore_expired`, `name_taken` or `not_found` when it can't be
    ///   restored.
    func restoreTemplate(id: String) async throws(APIError) -> Template {
        try await perform { Template(try await client.restoreTemplate(path: .init(id: id)).ok.body.json) }
    }

    /// Adds an expense item.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - draft: The item to add.
    /// - Returns: The new item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createExpenseItem(templateID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        try await perform {
            TemplateExpenseItem(try await client.createTemplateExpenseItem(
                path: .init(id: templateID), body: .json(draft.createSchema)).created.body.json)
        }
    }

    /// Replaces an expense item's fields. A nil note clears it.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    ///   - draft: The item's new values.
    /// - Returns: The updated item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateExpenseItem(templateID: String, itemID: String, _ draft: TemplateExpenseItemDraft) async throws(APIError) -> TemplateExpenseItem {
        try await perform {
            TemplateExpenseItem(try await client.updateTemplateExpenseItem(
                path: .init(id: templateID, itemId: itemID), body: .json(draft.updateSchema)).ok.body.json)
        }
    }

    /// Removes an expense item.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteExpenseItem(templateID: String, itemID: String) async throws(APIError) {
        try await perform {
            _ = try await client.deleteTemplateExpenseItem(path: .init(id: templateID, itemId: itemID)).noContent
        }
    }

    /// Adds an income item.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - draft: The item to add.
    /// - Returns: The new item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func createIncomeItem(templateID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        try await perform {
            TemplateIncomeItem(try await client.createTemplateIncomeItem(
                path: .init(id: templateID), body: .json(draft.createSchema)).created.body.json)
        }
    }

    /// Replaces an income item's fields. A nil note clears it.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    ///   - draft: The item's new values.
    /// - Returns: The updated item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateIncomeItem(templateID: String, itemID: String, _ draft: TemplateIncomeItemDraft) async throws(APIError) -> TemplateIncomeItem {
        try await perform {
            TemplateIncomeItem(try await client.updateTemplateIncomeItem(
                path: .init(id: templateID, itemId: itemID), body: .json(draft.updateSchema)).ok.body.json)
        }
    }

    /// Removes an income item.
    /// - Parameters:
    ///   - templateID: The template.
    ///   - itemID: The item.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteIncomeItem(templateID: String, itemID: String) async throws(APIError) {
        try await perform {
            _ = try await client.deleteTemplateIncomeItem(path: .init(id: templateID, itemId: itemID)).noContent
        }
    }

    /// Copies a template into a month.
    /// - Parameters:
    ///   - month: `YYYY-MM`.
    ///   - templateID: The template to copy.
    ///   - mode: Add the missing items, or replace the whole month.
    /// - Returns: The apply, and how many items were skipped and entries deleted.
    /// - Throws: `APIError` when it is refused or the server can't be reached; the month is
    ///   unchanged then.
    func applyTemplate(month: String, templateID: String, mode: ApplyMode) async throws(APIError) -> TemplateApplyResult {
        try await perform {
            let body = try await client.applyTemplateToMonth(
                path: .init(month: month), body: .json(.init(templateId: templateID, mode: .init(rawValue: mode.rawValue)))
            ).created.body.json
            return TemplateApplyResult(
                apply: TemplateApply(body.value1),
                skippedCount: body.value2.skippedCount,
                removedExpenseCount: body.value2.removedExpenseCount,
                removedIncomeEntryCount: body.value2.removedIncomeEntryCount
            )
        }
    }

    /// Lists a month's template applies.
    /// - Parameter month: `YYYY-MM`.
    /// - Returns: The applies, newest first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func templateApplies(month: String) async throws(APIError) -> [TemplateApply] {
        try await perform {
            try await client.listTemplateApplies(query: .init(month: month)).ok.body.json.items.map(TemplateApply.init)
        }
    }

    /// Undoes a template apply.
    /// - Parameter id: The apply.
    /// - Returns: How many copies were removed and deleted entries restored.
    /// - Throws: `APIError`, with `apply_superseded` when a later apply has to be undone first.
    func undoTemplateApply(id: String) async throws(APIError) -> TemplateUndoResult {
        try await perform {
            let body = try await client.undoTemplateApply(path: .init(id: id)).ok.body.json
            return TemplateUndoResult(removedExpenseCount: body.removedExpenseCount,
                                      removedIncomeEntryCount: body.removedIncomeEntryCount,
                                      restoredExpenseCount: body.restoredExpenseCount,
                                      restoredIncomeEntryCount: body.restoredIncomeEntryCount)
        }
    }
}

extension TemplateSummary {
    /// Maps a template in the list.
    /// - Parameter schema: The API's template summary.
    init(_ schema: Components.Schemas.TemplateSummary) {
        self.init(id: schema.id, name: schema.name, expenseItemCount: schema.expenseItemCount,
                  incomeItemCount: schema.incomeItemCount, isDefault: schema.isDefault, updatedAt: schema.updatedAt)
    }
}

extension Template {
    /// Maps a template with its items.
    /// - Parameter schema: The API's template.
    init(_ schema: Components.Schemas.Template) {
        self.init(id: schema.id, name: schema.name,
                  expenseItems: schema.expenseItems.map(TemplateExpenseItem.init),
                  incomeItems: schema.incomeItems.map(TemplateIncomeItem.init))
    }
}

extension TemplateExpenseItem {
    /// Maps an expense item.
    /// - Parameter schema: The API's item.
    init(_ schema: Components.Schemas.TemplateExpenseItem) {
        self.init(id: schema.id, categoryID: schema.categoryId, merchant: Merchant(schema.merchant),
                  dayOfMonth: schema.dayOfMonth, amountCents: Int(schema.amountCents), note: schema.note,
                  sortOrder: schema.sortOrder)
    }
}

extension TemplateIncomeItem {
    /// Maps an income item.
    /// - Parameter schema: The API's item.
    init(_ schema: Components.Schemas.TemplateIncomeItem) {
        self.init(id: schema.id, incomeSourceID: schema.incomeSourceId, dayOfMonth: schema.dayOfMonth,
                  grossCents: Int(schema.grossCents), grossTaxableCents: Int(schema.grossTaxableCents),
                  netCents: Int(schema.netCents), note: schema.note, sortOrder: schema.sortOrder)
    }
}

extension TemplateApply {
    /// Maps a template apply.
    /// - Parameter schema: The API's apply.
    init(_ schema: Components.Schemas.TemplateApply) {
        self.init(id: schema.id, templateID: schema.templateId, templateName: schema.templateName,
                  month: schema.month, createdExpenseCount: schema.createdExpenseCount,
                  createdIncomeEntryCount: schema.createdIncomeEntryCount, unconfirmedCount: schema.unconfirmedCount,
                  restorable: schema.restorable)
    }
}

extension TemplateExpenseItemDraft {
    var createSchema: Components.Schemas.TemplateExpenseItemCreate {
        .init(categoryId: categoryID, merchantName: merchantName, dayOfMonth: dayOfMonth,
              amountCents: Int64(amountCents), note: note)
    }

    var updateSchema: Components.Schemas.TemplateExpenseItemUpdate {
        .init(categoryId: categoryID, merchantName: merchantName, dayOfMonth: dayOfMonth,
              amountCents: Int64(amountCents), note: note ?? "")
    }
}

extension TemplateIncomeItemDraft {
    var createSchema: Components.Schemas.TemplateIncomeItemCreate {
        .init(incomeSourceId: incomeSourceID, dayOfMonth: dayOfMonth, grossCents: Int64(grossCents),
              grossTaxableCents: Int64(grossTaxableCents), netCents: Int64(netCents), note: note)
    }

    var updateSchema: Components.Schemas.TemplateIncomeItemUpdate {
        .init(incomeSourceId: incomeSourceID, dayOfMonth: dayOfMonth, grossCents: Int64(grossCents),
              grossTaxableCents: Int64(grossTaxableCents), netCents: Int64(netCents), note: note ?? "")
    }
}
