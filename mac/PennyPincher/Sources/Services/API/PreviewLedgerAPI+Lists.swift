import Foundation
#if DEBUG
/// Answers for the Settings lists (Merchants, Templates, Data) in SwiftUI previews only.
extension PreviewLedgerAPI {
    func recolorCategory(id: String, color: String?) async throws(APIError) -> ExpenseCategory {
        ExpenseCategory(id: id, name: "Food", color: color, isSaving: false, isProtected: false, sortOrder: 3)
    }

    func similarMerchants(name: String) async throws(APIError) -> [String] {
        if failing { throw failure }
        return []
    }

    func merchantList(search: String) async throws(APIError) -> [MerchantSummary] {
        if failing { throw APIError.network() }
        if emptyLists { return [] }
        let all = [("Bakery", 4), ("Brokerage", 12), ("Cinema", 3), ("Corner Market", 41), ("corner mkt", 2),
                   ("Landlord", 12), ("Power Co", 12)]
            .enumerated().map { index, item in MerchantSummary(id: "m\(index)", name: item.0, entryCount: item.1) }
        let text = search.trimmingCharacters(in: .whitespaces).lowercased()
        return text.isEmpty ? all : all.filter { $0.name.lowercased().contains(text) }
    }

    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant {
        Merchant(id: id, name: name)
    }

    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult {
        MerchantMergeResult(merchant: Merchant(id: ids.first ?? "m", name: name), entriesChanged: 2, savedTrendsChanged: 0)
    }

    func setDefaultTemplate(id: String) async throws(APIError) -> Template {
        Template(id: id, name: "Typical month", expenseItems: [], incomeItems: [])
    }

    func restoreTemplate(id: String) async throws(APIError) -> Template {
        Template(id: id, name: "Typical month", expenseItems: [], incomeItems: [])
    }

    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult {
        if failing { throw APIError.network() }
        return DeleteAllDataResult(expenses: 6, incomeEntries: 1, templates: 2, merchants: 7, savedTrends: 0, imports: 0)
    }
}
#endif
