extension APIClient: CategoriesAPI {
    /// Reads every category (`GET /v1/categories`).
    /// - Returns: The categories, in the user's order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categories() async throws(APIError) -> [ExpenseCategory] {
        try await perform { try await client.listCategories().ok.body.json.items.map(ExpenseCategory.init) }
    }

    /// Reads each category's counts and totals (`GET /v1/categories/stats`).
    /// - Parameter year: The year the year totals cover.
    /// - Returns: One item per category.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categoryStats(year: Int) async throws(APIError) -> [CategoryStats] {
        try await perform {
            try await client.listCategoryStats(query: .init(year: year)).ok.body.json.items.map(CategoryStats.init)
        }
    }

    /// Adds a category (`POST /v1/categories`).
    /// - Parameter name: The new category's name.
    /// - Returns: The new category.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createCategory(name: String) async throws(APIError) -> ExpenseCategory {
        try await perform {
            ExpenseCategory(try await client.createCategory(body: .json(.init(name: name))).created.body.json)
        }
    }

    /// Renames a category; the `PATCH` sends only the name.
    /// - Parameters:
    ///   - id: The category to rename.
    ///   - name: The new name.
    /// - Returns: The renamed category.
    /// - Throws: `APIError`, with `name_taken` or `protected_resource` when the server refuses the
    ///   name.
    func renameCategory(id: String, name: String) async throws(APIError) -> ExpenseCategory {
        try await perform {
            ExpenseCategory(try await client.updateCategory(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    /// Changes a category's colour; the `PATCH` sends only the colour.
    /// - Parameters:
    ///   - id: The category to recolour.
    ///   - color: `#RRGGBB`, or nil to go back to the automatic colour.
    /// - Returns: The updated category.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func recolorCategory(id: String, color: String?) async throws(APIError) -> ExpenseCategory {
        // A nil colour must be sent as `null` to clear it (JSONNullMiddleware).
        let body = Components.Schemas.CategoryUpdate(color: color ?? JSONNullMiddleware.marker)
        return try await perform {
            ExpenseCategory(try await client.updateCategory(path: .init(id: id), body: .json(body)).ok.body.json)
        }
    }

    /// Deletes a category; the server moves what it holds to "Other".
    /// - Parameter id: The category to delete.
    /// - Throws: `APIError`, with `protected_resource` for "Other".
    func deleteCategory(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteCategory(path: .init(id: id)).noContent }
    }

    /// Undoes a category delete.
    /// - Parameter id: The deleted category's old id.
    /// - Returns: The restored category, whose id may be new.
    /// - Throws: `APIError`, with `restore_expired`, `name_taken` or `not_found` when it can't be
    ///   restored.
    func restoreCategory(id: String) async throws(APIError) -> ExpenseCategory {
        try await perform { ExpenseCategory(try await client.restoreCategory(path: .init(id: id)).ok.body.json) }
    }

    /// Saves the categories' order (`PUT /v1/categories/order`).
    /// - Parameter ids: Every category id, in the new order.
    /// - Returns: The categories in that order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func reorderCategories(ids: [String]) async throws(APIError) -> [ExpenseCategory] {
        try await perform {
            try await client.reorderCategories(body: .json(.init(ids: ids))).ok.body.json.items.map(ExpenseCategory.init)
        }
    }

    /// Reads every label (`GET /v1/labels`).
    /// - Returns: The labels, oldest first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func labels() async throws(APIError) -> [SpendingLabel] {
        try await perform { try await client.listLabels().ok.body.json.items.map(SpendingLabel.init) }
    }

    /// Adds a label (`POST /v1/labels`).
    /// - Parameter name: The new label's name.
    /// - Returns: The new label.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createLabel(name: String) async throws(APIError) -> SpendingLabel {
        try await perform { SpendingLabel(try await client.createLabel(body: .json(.init(name: name))).created.body.json) }
    }

    /// Renames a label.
    /// - Parameters:
    ///   - id: The label.
    ///   - name: The new name.
    /// - Returns: The renamed label.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func renameLabel(id: String, name: String) async throws(APIError) -> SpendingLabel {
        try await perform {
            SpendingLabel(try await client.updateLabel(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    /// Deletes a label.
    /// - Parameter id: The label.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteLabel(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteLabel(path: .init(id: id)).noContent }
    }

    /// Sets an expense's labels (`PUT /v1/expenses/{id}/labels`).
    /// - Parameters:
    ///   - expenseID: The expense.
    ///   - labelIDs: Every label it should carry.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func setExpenseLabels(expenseID: String, labelIDs: [String]) async throws(APIError) {
        try await perform {
            _ = try await client.setExpenseLabels(path: .init(id: expenseID), body: .json(.init(labelIds: labelIDs))).ok
        }
    }

    /// Reads every income source (`GET /v1/income-sources`).
    /// - Returns: The sources, in the user's order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func incomeSources() async throws(APIError) -> [IncomeSource] {
        try await perform { try await client.listIncomeSources().ok.body.json.items.map(IncomeSource.init) }
    }

    /// Reads each source's counts and totals (`GET /v1/income-sources/stats`).
    /// - Parameter year: The year the cent totals cover.
    /// - Returns: One item per source.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func incomeSourceStats(year: Int) async throws(APIError) -> [IncomeSourceStats] {
        try await perform {
            try await client.listIncomeSourceStats(query: .init(year: year)).ok.body.json.items.map(IncomeSourceStats.init)
        }
    }

    /// Adds an income source (`POST /v1/income-sources`).
    /// - Parameter name: The new source's name.
    /// - Returns: The new source.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createIncomeSource(name: String) async throws(APIError) -> IncomeSource {
        try await perform {
            IncomeSource(try await client.createIncomeSource(body: .json(.init(name: name))).created.body.json)
        }
    }

    /// Renames an income source.
    /// - Parameters:
    ///   - id: The source to rename.
    ///   - name: The new name.
    /// - Returns: The renamed source.
    /// - Throws: `APIError`, with `name_taken` or `protected_resource` when the server refuses the
    ///   name.
    func renameIncomeSource(id: String, name: String) async throws(APIError) -> IncomeSource {
        try await perform {
            IncomeSource(try await client.updateIncomeSource(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    /// Deletes an income source that has no entries.
    /// - Parameter id: The source to delete.
    /// - Throws: `APIError`, with `source_has_entries` or `protected_resource` when it has to stay.
    func deleteIncomeSource(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteIncomeSource(path: .init(id: id)).noContent }
    }

    /// Saves the income sources' order (`PUT /v1/income-sources/order`).
    /// - Parameter ids: Every source id, in the new order.
    /// - Returns: The sources in that order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func reorderIncomeSources(ids: [String]) async throws(APIError) -> [IncomeSource] {
        try await perform {
            try await client.reorderIncomeSources(body: .json(.init(ids: ids))).ok.body.json.items.map(IncomeSource.init)
        }
    }
}

extension SpendingLabel {
    /// Maps a label.
    /// - Parameter schema: The API's label.
    init(_ schema: Components.Schemas.Label) {
        self.init(id: schema.id, name: schema.name, expenseCount: schema.expenseCount)
    }
}

extension LabelCategoryTotal {
    /// Maps a label's category total.
    /// - Parameter schema: The API's total.
    init(_ schema: Components.Schemas.LabelCategory) {
        self.init(categoryID: schema.categoryId, totalCents: Int(schema.totalCents), expenseCount: schema.expenseCount)
    }
}
