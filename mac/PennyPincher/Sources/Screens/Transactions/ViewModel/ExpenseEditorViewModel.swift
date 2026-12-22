import Foundation
import Observation

/// The Edit expense sheet: sends only the changed fields. A negative amount is
/// a refund. Editing an unconfirmed copy also confirms it (the API does that).
@MainActor
@Observable
final class ExpenseEditorViewModel: Identifiable {
    let id = UUID()
    let original: Expense
    let categories: [ExpenseCategory]
    var date: String
    var merchant: String
    var categoryID: String
    var amount: String
    var note: String
    /// Empty where the entry's labels aren't known (Search), which offers none.
    let labels: [SpendingLabel]
    var labelIDs: [String]
    private(set) var errors: [ExpenseField: String] = [:]
    private(set) var errorMessage: String?
    private(set) var isSaving = false

    @ObservationIgnored private let api: EntriesAPI
    @ObservationIgnored private let onSaved: @MainActor () async -> Void

    /// Fills the form from the expense.
    /// - Parameters:
    ///   - expense: The expense or refund to edit.
    ///   - categories: The categories to pick from.
    ///   - labels: The labels to offer; empty offers none.
    ///   - api: Saves the changes.
    ///   - onSaved: Runs after a save, before the sheet closes.
    init(expense: Expense, categories: [ExpenseCategory], labels: [SpendingLabel] = [], api: EntriesAPI,
         onSaved: @escaping @MainActor () async -> Void) {
        original = expense
        self.labels = labels
        labelIDs = expense.labelIDs
        self.categories = categories
        self.api = api
        self.onSaved = onSaved
        date = expense.date
        merchant = expense.merchant.name
        categoryID = expense.categoryID
        amount = Money.inputText(expense.amountCents)
        note = expense.note ?? ""
    }

    var title: LocalizedStringResource {
        isRefund ? "edit.expense.titleRefund" : "edit.expense.title"
    }

    var isRefund: Bool { (Money.parse(amount) ?? original.amountCents) < 0 }

    /// Only what differs from the saved expense.
    var changes: ExpenseChanges {
        var changes = ExpenseChanges()
        if date != original.date { changes.date = date }
        if merchant.trimmed != original.merchant.name { changes.merchantName = merchant.trimmed }
        if categoryID != original.categoryID { changes.categoryID = categoryID }
        if let cents = Money.parse(amount), cents != original.amountCents { changes.amountCents = cents }
        if note.trimmed != (original.note ?? "") { changes.note = note.trimmed }
        return changes
    }

    /// The message to show on a field.
    /// - Parameter field: The field.
    /// - Returns: The message, or nil.
    func error(_ field: ExpenseField) -> String? { errors[field] }

    /// Saves and returns true when the sheet can close.
    /// Nothing is sent when nothing changed.
    /// - Returns: False when a field has a problem, the server refused it, or a save is running.
    func save() async -> Bool {
        guard !isSaving else { return false }
        var row = ExpenseRow(date: date)
        row.merchant = merchant
        row.categoryID = categoryID
        row.amount = amount
        row.note = note
        errors = row.validate()
        errorMessage = nil
        guard errors.isEmpty else { return false }
        let changes = changes
        // Labels go on their own route, so labelling alone doesn't confirm a template copy.
        let relabelled = !isRefund && Set(labelIDs) != Set(original.labelIDs)
        guard !changes.isEmpty || relabelled else { return true }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            if !changes.isEmpty { _ = try await api.updateExpense(id: original.id, changes) }
            if relabelled { try await api.setExpenseLabels(expenseID: original.id, labelIDs: labelIDs) }
            await onSaved()
            return true
        } catch {
            for detail in error.details {
                if let field = ExpenseField(apiField: detail.field), errors[field] == nil { errors[field] = detail.issue }
            }
            errorMessage = errors.isEmpty ? error.message : nil
            return false
        }
    }
}
