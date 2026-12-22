import Foundation
#if DEBUG
/// Answers for the Settings lists (Merchants, Templates, Data) in SwiftUI previews only.
extension PreviewLedgerAPI {
    /// Answers with a "Food" category in the chosen colour.
    /// - Parameters:
    ///   - id: Echoed in the answer.
    ///   - color: Echoed in the answer.
    /// - Returns: The category.
    /// - Throws: Never; the protocol requires the declaration.
    func recolorCategory(id: String, color: String?) async throws(APIError) -> ExpenseCategory {
        ExpenseCategory(id: id, name: "Food", color: color, isSaving: false, isProtected: false, sortOrder: 3)
    }

    /// Answers that no stored name is close.
    /// - Parameter name: Ignored.
    /// - Returns: An empty list.
    /// - Throws: A network `APIError` when `failing` is set.
    func similarMerchants(name: String) async throws(APIError) -> [String] {
        if failing { throw failure }
        return []
    }

    /// Eight made-up merchants, or none when `emptyLists` is set.
    /// - Parameter search: Text to find anywhere in the name, ignoring case.
    /// - Returns: The matching merchants.
    /// - Throws: A network `APIError` when `failing` is set.
    func merchantList(search: String) async throws(APIError) -> [MerchantSummary] {
        if failing { throw APIError.network() }
        if emptyLists { return [] }
        let all = [("Bakery", 4, 0), ("Brokerage", 12, 1), ("Cinema", 3, 0), ("Corner Market", 41, 1), ("corner mkt", 2, 0),
                   ("Landlord", 12, 1), ("Old Gym", 0, 0), ("Power Co", 12, 1)]
            .map { item in
                MerchantSummary(id: "m-\(item.0)", name: item.0, entryCount: item.1, templateItemCount: item.2,
                                savedTrendCount: item.0 == "Old Gym" ? 1 : 0)
            }
        let text = search.trimmingCharacters(in: .whitespaces).lowercased()
        return text.isEmpty ? all : all.filter { $0.name.lowercased().contains(text) }
    }

    /// One made-up pair, or none when `emptyLists` is set.
    /// - Returns: The pairs.
    /// - Throws: A network `APIError` when `failing` is set.
    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion] {
        if failing { throw APIError.network() }
        if emptyLists { return [] }
        return [MerchantSuggestion(first: MerchantSummary(id: "m-Corner Market", name: "Corner Market", entryCount: 41),
                                   second: MerchantSummary(id: "m-corner mkt", name: "corner mkt", entryCount: 2))]
    }

    /// Accepts the dismissal and changes nothing.
    /// - Parameter ids: Ignored.
    /// - Throws: A network `APIError` when `failing` is set.
    func dismissMerchantSuggestion(ids: [String]) async throws(APIError) {
        if failing { throw failure }
    }

    /// Answers as if the rename worked.
    /// - Parameters:
    ///   - id: Echoed in the answer.
    ///   - name: Echoed in the answer.
    /// - Returns: The merchant with its new name.
    /// - Throws: Never; the protocol requires the declaration.
    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant {
        Merchant(id: id, name: name)
    }

    /// Answers as if the merge moved two entries.
    /// - Parameters:
    ///   - ids: The first is the merchant kept.
    ///   - name: The kept merchant's name.
    /// - Returns: The made-up result.
    /// - Throws: Never; the protocol requires the declaration.
    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult {
        MerchantMergeResult(merchant: Merchant(id: ids.first ?? "m", name: name), entriesChanged: 2, savedTrendsChanged: 0, undoID: "u1")
    }

    /// Answers as if the undo moved two entries back.
    /// - Parameter id: Ignored.
    /// - Returns: The made-up result.
    /// - Throws: A network `APIError` when `failing` is set.
    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult {
        if failing { throw failure }
        return MerchantMergeUndoResult(entriesChanged: 2, savedTrendsChanged: 0)
    }

    /// Accepts the delete and changes nothing.
    /// - Parameter id: Ignored.
    /// - Throws: A network `APIError` when `failing` is set.
    func deleteMerchant(id: String) async throws(APIError) {
        if failing { throw failure }
    }

    /// Answers with an empty "Typical month" template.
    /// - Parameter id: Echoed in the answer.
    /// - Returns: The template.
    /// - Throws: Never; the protocol requires the declaration.
    func setDefaultTemplate(id: String) async throws(APIError) -> Template {
        Template(id: id, name: "Typical month", expenseItems: [], incomeItems: [])
    }

    /// Answers with an empty "Typical month" template.
    /// - Parameter id: Echoed in the answer.
    /// - Returns: The template.
    /// - Throws: Never; the protocol requires the declaration.
    func restoreTemplate(id: String) async throws(APIError) -> Template {
        Template(id: id, name: "Typical month", expenseItems: [], incomeItems: [])
    }

    /// Answers as if everything had been deleted.
    /// - Parameter confirm: Ignored.
    /// - Returns: Made-up counts.
    /// - Throws: A network `APIError` when `failing` is set.
    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult {
        if failing { throw APIError.network() }
        return DeleteAllDataResult(expenses: 6, incomeEntries: 1, templates: 2, merchants: 7, savedTrends: 0, imports: 0)
    }
}
#endif
