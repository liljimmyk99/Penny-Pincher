import Foundation
import Observation

/// The New Trend sheet: a name, what to match (a merchant, a category or note
/// text), the measure and the time range. A merchant or note trend may be
/// narrowed to one category or split by category, not both. The merchant must
/// be one the person has used. Given a saved trend, it edits that trend instead.
@MainActor
@Observable
final class NewTrendViewModel: Identifiable {
    static let maxSuggestions = 8

    let id = UUID()
    let categories: [ExpenseCategory]
    let merchants: [Merchant]
    /// The trend being edited; nil for a new one.
    let editing: SavedTrend?
    var name = ""
    var matchType: SavedTrend.MatchType = .merchant {
        didSet { errors[.value] = nil }
    }
    var merchant = ""
    var categoryID = ""
    var text = ""
    /// The narrowing category of a merchant or note trend; empty means any category.
    var filterCategoryID = "" {
        didSet { errors[.filter] = nil }
    }
    var splitByCategory = false {
        didSet { errors[.filter] = nil }
    }
    var range: TrendRange = .last12 {
        didSet { errors[.since] = nil }
    }
    /// `YYYY-MM-DD`, used when `range` is `.since`.
    var sinceDate: String
    var measure: TrendMeasure = .amount
    private(set) var errors: [NewTrendField: String] = [:]
    private(set) var errorMessage: String?
    private(set) var isSaving = false

    @ObservationIgnored private let api: TrendsAPI
    @ObservationIgnored private let today: String
    @ObservationIgnored private let onSaved: @MainActor (SavedTrend) async -> Void

    /// Creates the form. A new trend's "since" date starts eleven months before the current month.
    /// - Parameters:
    ///   - categories: The categories to pick from.
    ///   - merchants: The merchants it can match.
    ///   - api: Saves the trend.
    ///   - today: Today as `YYYY-MM-DD`; a "since" date can't be after it.
    ///   - editing: The trend to edit, or nil for a new one.
    ///   - onSaved: Takes the saved trend, before the sheet closes.
    init(categories: [ExpenseCategory], merchants: [Merchant], api: TrendsAPI, today: String = CalendarDate.today(),
         editing: SavedTrend? = nil, onSaved: @escaping @MainActor (SavedTrend) async -> Void) {
        self.categories = categories
        self.merchants = merchants
        self.api = api
        self.today = today
        self.editing = editing
        sinceDate = CalendarDate.bounds(of: CalendarDate.shiftMonth(CalendarDate.month(of: today), by: -11)).first
        self.onSaved = onSaved
        guard let trend = editing else { return }
        name = trend.name
        matchType = trend.matchType
        merchant = trend.merchantID.flatMap { id in merchants.first { $0.id == id }?.name } ?? ""
        if trend.matchType == .category { categoryID = trend.categoryID ?? "" }
        text = trend.matchText ?? ""
        filterCategoryID = trend.narrowingCategoryID ?? ""
        splitByCategory = trend.splitByCategory
        range = trend.range
        if let since = trend.sinceDate { sinceDate = since }
        measure = trend.measure
    }

    var isEditing: Bool { editing != nil }

    /// The category filter and "Split by category" apply to merchant and note trends only.
    var showsCategoryOptions: Bool { matchType != .category }
    /// A narrowing category and a split by category exclude each other.
    var canPickFilterCategory: Bool { !splitByCategory }
    var canSplit: Bool { filterCategoryID.isEmpty }
    var showsSinceDate: Bool { range == .since }

    /// The earliest "since" date the chart can show (the API charts at most
    /// `CustomTrendsViewModel.maxMonths` months).
    var earliestSinceDate: String {
        CalendarDate.bounds(of: CalendarDate.shiftMonth(CalendarDate.month(of: today),
                                                        by: 1 - CustomTrendsViewModel.maxMonths)).first
    }

    var valueTitle: LocalizedStringResource {
        switch matchType {
        case .merchant: "trends.new.merchant"
        case .category: "trends.new.category"
        case .note: "trends.new.note"
        }
    }

    /// Past merchants starting with what's typed, for autocomplete.
    var merchantSuggestions: [Merchant] {
        let typed = merchant.trimmed.lowercased()
        let found = typed.isEmpty ? merchants : merchants.filter { $0.name.lowercased().hasPrefix(typed) }
        return Array(found.prefix(Self.maxSuggestions))
    }

    /// The message to show on a field.
    /// - Parameter field: The field.
    /// - Returns: The message, or nil.
    func error(_ field: NewTrendField) -> String? { errors[field] }

    /// The trend to create, or nil with `errors` set.
    /// - Returns: The draft. It is also what an edit sends.
    func draft() -> SavedTrendDraft? {
        var found: [NewTrendField: String] = [:]
        let trimmedName = name.trimmed
        if trimmedName.isEmpty { found[.name] = String(localized: "trends.new.error.name") }
        var draft = SavedTrendDraft(name: trimmedName, matchType: matchType, measure: measure)
        switch matchType {
        case .merchant:
            let typed = merchant.trimmed
            if let match = merchants.first(where: { $0.name.lowercased() == typed.lowercased() }) {
                draft.merchantID = match.id
            } else {
                found[.value] = typed.isEmpty ? String(localized: "trends.new.error.chooseMerchant")
                    : String(localized: "trends.new.error.unknownMerchant")
            }
        case .category:
            if categories.contains(where: { $0.id == categoryID }) {
                draft.categoryID = categoryID
            } else {
                found[.value] = String(localized: "trends.new.error.chooseCategory")
            }
        case .note:
            let typed = text.trimmed
            if typed.isEmpty { found[.value] = String(localized: "trends.new.error.note") } else { draft.matchText = typed }
        }
        if matchType != .category {
            if !filterCategoryID.isEmpty {
                if splitByCategory {
                    found[.filter] = String(localized: "trends.new.error.splitWithCategory")
                } else if categories.contains(where: { $0.id == filterCategoryID }) {
                    draft.categoryID = filterCategoryID
                } else {
                    found[.filter] = String(localized: "trends.new.error.chooseCategory")
                }
            }
            draft.splitByCategory = splitByCategory && filterCategoryID.isEmpty
        }
        draft.range = range
        if range == .since {
            if !CalendarDate.isValid(sinceDate) || sinceDate > today {
                found[.since] = String(localized: "trends.new.error.sinceFuture")
            } else if sinceDate < earliestSinceDate {
                found[.since] = String(localized: "trends.new.error.sinceTooEarly \(Formats.current.date(earliestSinceDate))")
            } else {
                draft.sinceDate = sinceDate
            }
        }
        errors = found
        return found.isEmpty ? draft : nil
    }

    /// Saves and returns true when the sheet can close.
    /// Creates the trend, or updates the one being edited.
    /// - Returns: False when a field has a problem, the server refused it, or a save is running.
    func save() async -> Bool {
        guard !isSaving else { return false }
        errorMessage = nil
        guard let draft = draft() else { return false }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            let saved = if let editing {
                try await api.updateSavedTrend(id: editing.id, draft)
            } else {
                try await api.createSavedTrend(draft)
            }
            await onSaved(saved)
            return true
        } catch {
            if let detail = error.details.first(where: { $0.field == "name" }) {
                errors[.name] = detail.issue
            } else {
                errorMessage = error.message
            }
            return false
        }
    }
}
