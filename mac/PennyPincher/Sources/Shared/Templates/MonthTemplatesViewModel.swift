import Foundation
import Observation

/// Starting a month from a template (web/AGENTS.md, Empty states → New month):
/// the offer for an empty month, applying (add missing or replace for a month
/// that has data), and the newest apply's Undo. Shared by Summary, Transactions
/// and the Templates screen's Apply sheet.
@MainActor
@Observable
final class MonthTemplatesViewModel {
    let month: MonthSelection
    private(set) var templates: [TemplateSummary] = []
    private(set) var applies: [TemplateApply] = []
    private(set) var categories: [ExpenseCategory] = []
    private(set) var sources: [IncomeSource] = []
    /// The template the offer previews.
    private(set) var preview: Template?
    var selectedTemplateID = ""
    /// "Start blank" hides the offer for this visit only.
    private(set) var startedBlank = false
    var pendingApply: ApplyChoiceRequest?
    var pendingUndo: UndoApplyRequest?
    private(set) var isWorking = false
    private(set) var errorMessage: String?
    private(set) var statusMessage: String?

    @ObservationIgnored private let api: LedgerAPI
    /// Runs after an apply or undo changed the month's entries.
    @ObservationIgnored var onChange: @MainActor () async -> Void = {}

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: The API it reads and writes through.
    ///   - month: The month shared with the other screens.
    init(api: LedgerAPI, month: MonthSelection) {
        self.api = api
        self.month = month
    }

    // MARK: Loading

    /// Loads the templates, the categories and sources that label their items, the month's applies
    /// and the offer's preview. Keeps the chosen template if it is still there, else picks the
    /// first with items. A failure sets `errorMessage`.
    func load() async {
        do throws(APIError) {
            templates = try await api.templates()
            categories = try await api.categories()
            sources = try await api.incomeSources()
            applies = try await api.templateApplies(month: month.month)
            if !offerTemplates.contains(where: { $0.id == selectedTemplateID }) {
                selectedTemplateID = offerTemplates.first?.id ?? ""
            }
            try await loadPreview()
        } catch {
            errorMessage = error.message
        }
    }

    /// The applies, after the month's entries changed (confirm, edit, delete).
    func refreshApplies() async {
        let current = month.month
        guard let found = try? await api.templateApplies(month: current), current == month.month else { return }
        applies = found
    }

    /// Clears what belonged to the old month (messages, dialogs, "Start blank") and reads the new
    /// month's applies.
    func monthChanged() async {
        startedBlank = false
        statusMessage = nil
        pendingApply = nil
        pendingUndo = nil
        await refreshApplies()
    }

    // MARK: Offer

    /// Templates worth copying: an empty one has nothing to offer.
    var offerTemplates: [TemplateSummary] { templates.filter { $0.itemCount > 0 } }

    var canOffer: Bool { !startedBlank && !offerTemplates.isEmpty }

    var offerTitle: String { String(localized: "month.offer.title \(month.title)") }
    var copyTitle: String { String(localized: "month.offer.copy \(month.title)") }

    /// Hides the offer until the month changes or a template is applied.
    func startBlank() {
        startedBlank = true
    }

    /// Chooses the template the offer previews and loads its items. A failure sets `errorMessage`.
    /// - Parameter id: The template's id; empty clears the preview.
    func select(_ id: String) async {
        selectedTemplateID = id
        do throws(APIError) {
            try await loadPreview()
        } catch {
            errorMessage = error.message
        }
    }

    var previewRows: [TemplatePreviewRow] {
        guard let preview else { return [] }
        let income = preview.incomeItems.map { item in
            TemplatePreviewRow(
                id: item.id, day: item.dayOfMonth,
                title: label(sources.first { $0.id == item.incomeSourceID }?.name ?? "", item.note),
                amountText: Money.format(item.netCents), isIncome: true)
        }
        let expenses = preview.expenseItems.map { item in
            TemplatePreviewRow(id: item.id, day: item.dayOfMonth, title: label(item.merchant.name, item.note),
                               amountText: Money.format(item.amountCents), isIncome: false)
        }
        return (income + expenses).sorted { ($0.day, $0.id) < ($1.day, $1.id) }
    }

    var previewTotals: TemplateTotals? {
        preview.map { TemplateTotals($0, categories: categories) }
    }

    /// "<name> · <note>", the way the template editor labels a row.
    /// - Parameters:
    ///   - name: The merchant or income source.
    ///   - note: The item's note, or nil.
    /// - Returns: The name alone when the note is missing or blank.
    private func label(_ name: String, _ note: String?) -> String {
        guard let note = note?.trimmed, !note.isEmpty else { return name }
        return "\(name) · \(note)"
    }

    // MARK: Apply and undo

    /// Applies at once to an empty month; a month with entries asks how first.
    /// The entries are read now, so an unknown month is never taken for empty.
    /// A failed read applies nothing and sets `errorMessage`.
    /// - Parameter templateID: The template to copy.
    func apply(_ templateID: String) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        let target = month.month
        do throws(APIError) {
            let expenses = try await api.expenses(ExpenseQuery(month: target)).count
            let income = try await api.incomeEntries(month: target).count
            guard target == month.month else { return }
            errorMessage = nil
            if expenses + income == 0 {
                try await perform(templateID, month: target, mode: .addMissing)
            } else {
                let title = CalendarDate.monthTitle(target)
                pendingApply = ApplyChoiceRequest(
                    templateID: templateID, month: target,
                    title: String(localized: "month.apply.title \(title)"),
                    message: String(localized: "month.apply.message \(expenses) \(income) \(title) \(expenses + income)"))
            }
        } catch {
            errorMessage = error.message
        }
    }

    /// Applies the way the person chose in the dialog. Takes the request from the dialog, which may
    /// already have cleared `pendingApply`. Does nothing if the month has changed since. A failure
    /// sets `errorMessage`.
    /// - Parameters:
    ///   - request: What the dialog asked about.
    ///   - mode: Add the missing items, or replace the whole month.
    func apply(_ request: ApplyChoiceRequest, mode: ApplyMode) async {
        pendingApply = nil
        guard !isWorking, request.month == month.month else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await perform(request.templateID, month: request.month, mode: mode)
        } catch {
            errorMessage = error.message
        }
    }

    /// Closes the apply dialog without applying.
    func cancelApply() {
        pendingApply = nil
    }

    /// The month's newest apply that Undo still does something for.
    var undoableApply: TemplateApply? {
        applies.first { $0.month == month.month && ($0.unconfirmedCount > 0 || $0.restorable) }
    }

    /// Undo stays offered with nothing left unconfirmed when it restores deleted entries.
    var offersRestore: Bool { undoableApply?.restorable == true }

    /// The unconfirmed banner: what the newest copy added, the plain count, or
    /// (nothing unconfirmed) that the replaced month can still be restored.
    /// - Parameter unconfirmed: How many of the month's entries are unconfirmed.
    /// - Returns: The banner's localized text.
    func bannerText(unconfirmed: Int) -> String {
        if unconfirmed == 0 { return String(localized: "month.restorable.banner \(month.title)") }
        guard let apply = undoableApply, apply.unconfirmedCount > 0 else {
            return String(localized: "transactions.unconfirmed.banner \(unconfirmed)")
        }
        return String(localized: "transactions.applied.banner \(apply.createdCount) \(apply.templateName ?? "")")
    }

    /// Asks first when the apply deleted entries; otherwise undoes at once.
    func undo() async {
        guard let apply = undoableApply else { return }
        if apply.restorable {
            pendingUndo = UndoApplyRequest(
                applyID: apply.id,
                title: String(localized: "month.undo.title \(month.title)"),
                message: String(localized: "month.undo.message \(month.title)"))
        } else {
            await undo(apply.id)
        }
    }

    /// Undoes an apply, then reloads the month. `statusMessage` says how many copies were removed
    /// and entries restored. When a newer apply has to be undone first (`apply_superseded`), it
    /// reloads and says so.
    /// - Parameter applyID: The apply to undo.
    func undo(_ applyID: String) async {
        pendingUndo = nil
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            let result = try await api.undoTemplateApply(id: applyID)
            applies = try await api.templateApplies(month: month.month)
            let removed = result.removedExpenseCount + result.removedIncomeEntryCount
            let restored = result.restoredExpenseCount + result.restoredIncomeEntryCount
            statusMessage = restored == 0
                ? String(localized: "month.undone \(removed)")
                : String(localized: "month.restored \(removed) \(restored)")
            errorMessage = nil
            await onChange()
        } catch {
            if error.code == "apply_superseded" {
                await refreshApplies()
                await onChange()
                errorMessage = String(localized: "month.undo.superseded")
            } else {
                errorMessage = error.message
            }
        }
    }

    /// Closes the undo dialog without undoing.
    func cancelUndo() {
        pendingUndo = nil
    }

    /// Clears the error and status messages.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
    }

    // MARK: Private

    /// Loads the chosen template's items for the offer, or clears them when none is chosen. Drops
    /// the answer if another template was chosen meanwhile.
    /// - Throws: `APIError` when the template can't be read.
    private func loadPreview() async throws(APIError) {
        guard !selectedTemplateID.isEmpty else {
            preview = nil
            return
        }
        let id = selectedTemplateID
        let found = try await api.template(id: id)
        guard id == selectedTemplateID else { return }
        preview = found
    }

    /// Applies a template and reports what it did in `statusMessage`, then reloads the month.
    /// - Parameters:
    ///   - templateID: The template to copy.
    ///   - target: The `YYYY-MM` month to fill.
    ///   - mode: Add the missing items, or replace the whole month.
    /// - Throws: `APIError` when the apply is refused; nothing has changed then.
    private func perform(_ templateID: String, month target: String, mode: ApplyMode) async throws(APIError) {
        let result = try await api.applyTemplate(month: target, templateID: templateID, mode: mode)
        statusMessage = String(localized: "month.applied \(CalendarDate.monthTitle(target)) \(result.apply.createdCount) \(result.skippedCount) \(result.removedExpenseCount + result.removedIncomeEntryCount)")
        errorMessage = nil
        startedBlank = false
        // The apply is saved, so a failed refresh must not read as a failed apply.
        await refreshApplies()
        await onChange()
    }
}
