import Foundation
import Observation

/// The menu bar quick add (root AGENTS.md §6.15, #262): log one expense
/// (merchant, amount, category, date, optional note) without opening the main
/// window. Online-only: when the save fails nothing is kept but the form.
@MainActor
@Observable
final class QuickAddViewModel {
    /// The signed-in account to save to; nil when signed out.
    @ObservationIgnored var target: @MainActor () -> QuickAddTarget?
    @ObservationIgnored private let today: () -> String
    @ObservationIgnored private let searchDelay: Duration
    @ObservationIgnored private let savedDuration: Duration
    @ObservationIgnored private var search: Task<Void, Never>?
    @ObservationIgnored private var statusTimer: Task<Void, Never>?
    @ObservationIgnored private var loadedAccountID: String?

    private(set) var phase: LoadPhase = .loading
    private(set) var categories: [ExpenseCategory] = []
    private(set) var row: ExpenseRow
    private(set) var suggestions: [Merchant] = []
    private(set) var errors: [ExpenseField: String] = [:]
    private(set) var errorMessage: String?
    /// "Saved", briefly, after a save.
    private(set) var statusMessage: String?
    private(set) var isSaving = false
    /// Bumped when the merchant field should take focus (opened, saved).
    private(set) var focusRequest = 0

    /// Creates an empty form dated today.
    /// - Parameters:
    ///   - target: Returns the signed-in account and its API, or nil when signed out.
    ///   - today: Returns today as `YYYY-MM-DD`; tests fix it.
    ///   - searchDelay: How long typing must pause before merchants are searched.
    ///   - savedDuration: How long "Saved" shows.
    init(target: @escaping @MainActor () -> QuickAddTarget?, today: @escaping () -> String = { CalendarDate.today() },
         searchDelay: Duration = .milliseconds(200), savedDuration: Duration = .seconds(3)) {
        self.target = target
        self.today = today
        self.searchDelay = searchDelay
        self.savedDuration = savedDuration
        row = ExpenseRow(date: today())
    }

    var isSignedIn: Bool { target() != nil }
    var canSave: Bool { phase == .loaded && !isSaving }

    // MARK: Fields

    var merchant: String {
        get { row.merchant }
        set {
            row.merchant = newValue
            merchantChanged()
        }
    }

    var amount: String {
        get { row.amount }
        set {
            row.amount = newValue
            edited(.amount)
        }
    }

    var categoryID: String {
        get { row.categoryID }
        set {
            row.categoryID = newValue
            row.categoryTouched = true
            edited(.category)
        }
    }

    var date: String {
        get { row.date }
        set {
            row.date = newValue
            edited(.date)
        }
    }

    var note: String {
        get { row.note }
        set {
            row.note = newValue
            edited(.note)
        }
    }

    /// The message to show on a field.
    /// - Parameter field: The field.
    /// - Returns: The message, or nil.
    func error(_ field: ExpenseField) -> String? { errors[field] }

    // MARK: Actions

    /// Quick add opened: load the categories (another account's form is dropped).
    func appeared() async {
        guard let target = target() else { return }
        if target.accountID != loadedAccountID {
            reset(date: today())
            categories = []
            phase = .loading
        }
        await load(target)
        focusRequest += 1
    }

    /// Loads the categories again after a failure.
    func retry() async {
        guard let target = target() else { return }
        await load(target)
    }

    /// Return or Save: one expense, dated as chosen (today by default).
    func save() async {
        guard let target = target(), canSave else { return }
        statusMessage = nil
        errorMessage = nil
        errors = row.validate()
        guard errors.isEmpty, let draft = row.draft else { return }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            _ = try await target.api.createExpenses([draft])
            reset(date: today())
            showSaved()
            focusRequest += 1
            target.onSaved()
        } catch {
            if error.code == APIError.networkCode {
                errorMessage = String(localized: "quickAdd.error.offline")
                return
            }
            let mapped = ExpenseRow.errors(from: error, sent: [row])
            errors = mapped.byRow[row.id] ?? [:]
            errorMessage = mapped.other.first ?? (errors.isEmpty ? error.userMessage : nil)
        }
    }

    // MARK: Private

    /// Loads the categories and clears a chosen one that is gone. A failure shows only when there
    /// are none from before.
    /// - Parameter target: The account to load for.
    private func load(_ target: QuickAddTarget) async {
        do throws(APIError) {
            let loaded = try await target.api.categories()
            categories = loaded
            loadedAccountID = target.accountID
            if !row.categoryID.isEmpty && !loaded.contains(where: { $0.id == row.categoryID }) {
                row.categoryID = ""
            }
            phase = .loaded
        } catch {
            if categories.isEmpty {
                phase = .failed(error.code == APIError.networkCode
                                ? String(localized: "quickAdd.error.offlineLoad") : error.userMessage)
            }
        }
    }

    /// Empties the form and its errors.
    /// - Parameter date: The date to start on, `YYYY-MM-DD`.
    private func reset(date: String) {
        search?.cancel()
        row = ExpenseRow(date: date)
        suggestions = []
        errors = [:]
        errorMessage = nil
    }

    /// Clears a field's error, and the messages, once it is edited.
    /// - Parameter field: The field.
    private func edited(_ field: ExpenseField) {
        errors[field] = nil
        errorMessage = nil
        statusMessage = nil
    }

    /// Shows "Saved" for a moment.
    private func showSaved() {
        statusMessage = String(localized: "quickAdd.saved")
        statusTimer?.cancel()
        let duration = savedDuration
        statusTimer = Task { [weak self] in
            try? await Task.sleep(for: duration)
            guard !Task.isCancelled else { return }
            self?.statusMessage = nil
        }
    }

    /// Suggest past merchants after a short pause; a known one brings its usual category.
    private func merchantChanged() {
        edited(.merchant)
        search?.cancel()
        let text = row.merchant.trimmed
        if let known = suggestions.first(where: { $0.name.caseInsensitiveCompare(text) == .orderedSame }) {
            if row.merchantID != known.id { resolve(known) }
            return
        }
        row.merchantID = nil
        guard !text.isEmpty, let target = target() else {
            suggestions = []
            return
        }
        let delay = searchDelay
        search = Task { [weak self] in
            if delay > .zero { try? await Task.sleep(for: delay) }
            guard !Task.isCancelled else { return }
            await self?.search(text, api: target.api)
        }
    }

    /// Fetches suggestions. Drops the answer if the text has changed since; a failure leaves the
    /// old ones.
    /// - Parameters:
    ///   - text: The trimmed text to search for.
    ///   - api: The account's API.
    private func search(_ text: String, api: any CategoriesAPI & EntriesAPI) async {
        guard let found = try? await api.merchants(prefix: text), row.merchant.trimmed == text else { return }
        suggestions = found
        if let known = found.first(where: { $0.name.caseInsensitiveCompare(text) == .orderedSame }) {
            resolve(known)
        }
    }

    /// The form names a known merchant: uses its usual category, unless the person chose one.
    /// - Parameter merchant: The merchant.
    private func resolve(_ merchant: Merchant) {
        row.merchantID = merchant.id
        guard !row.categoryTouched, let top = merchant.topCategoryID,
              categories.contains(where: { $0.id == top }) else { return }
        row.categoryID = top
        errors[.category] = nil
    }
}
