import Foundation
import Observation

/// Settings › Merchants (root §6.15): a searchable, sortable list with entry counts,
/// editing one (its name and transactions), and merging two or more into one name. The selection is kept across
/// searches, so spellings found by different searches can be merged together.
@MainActor
@Observable
final class MerchantsSettingsViewModel {
    @ObservationIgnored private let api: SearchScreenAPI
    @ObservationIgnored private let debounce: Duration
    let accountID: String
    /// Merchant names show on other screens: the window reloads them after a change.
    @ObservationIgnored var onChange: () -> Void = {}
    /// A merchant's transactions were edited or deleted: every screen with entries reloads.
    @ObservationIgnored var onEntriesChanged: () -> Void = {}

    private(set) var phase: LoadPhase = .loading
    private var loaded: [MerchantSummary] = []
    /// The table's sort, kept while the app runs: fewest entries first until a heading is clicked.
    var sortOrder = [KeyPathComparator(\MerchantSummary.entryCount)]
    /// Pairs that look like the same merchant.
    private(set) var suggestions: [MerchantSuggestion] = []
    var search = ""
    /// The search the list shows (nil before the first load).
    private(set) var loadedSearch: String?
    /// The table's selection, by id.
    var selection: Set<String> = []
    /// Every merchant seen, so a selected one hidden by the search keeps its name and count.
    private var known: [String: MerchantSummary] = [:]

    private(set) var isWorking = false
    private(set) var errorMessage: String?
    private(set) var statusMessage: String?

    // Edit: the name and the transactions
    private(set) var editTarget: MerchantSummary?
    /// The edited merchant's transactions, with Search's bulk edit.
    private(set) var entries: SearchViewModel?
    var renameText = ""
    private(set) var renameError: String?

    // Merge
    var showsMerge = false
    var mergeChoice = MergeChoice.newName
    var mergeNewName = ""
    private(set) var mergeError: String?
    /// The last merge, while Undo is offered.
    private(set) var mergeUndo: (id: String, message: String)?

    // Delete
    /// Drives the delete confirmation.
    private(set) var deleteTarget: MerchantSummary?

    /// Creates the view model; nothing loads until `searchChanged()` or `load()`.
    /// - Parameters:
    ///   - api: Reads and changes the merchants.
    ///   - accountID: The account it belongs to; another account gets a new one.
    ///   - debounce: How long typing must pause before the list is searched.
    init(api: SearchScreenAPI, accountID: String, debounce: Duration = .milliseconds(250)) {
        self.api = api
        self.accountID = accountID
        self.debounce = debounce
    }

    /// The merchants in the table's order; the same count is by name.
    var merchants: [MerchantSummary] {
        loaded.sorted(using: sortOrder + [KeyPathComparator(\.name, comparator: .localizedStandard)])
    }

    // MARK: Loading and search

    private var trimmedSearch: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Runs on appear and whenever the search changes (the view cancels the
    /// previous run): the first load is immediate, later ones wait for typing to pause.
    func searchChanged() async {
        if loadedSearch != nil {
            guard trimmedSearch != loadedSearch else { return }
            try? await Task.sleep(for: debounce)
            guard !Task.isCancelled else { return }
            await loadList()
        } else {
            await load()
        }
    }

    /// The list and the suggestions: on first load, retry and after a change.
    func load() async {
        await loadList()
        await loadSuggestions()
    }

    /// The suggestions are extra: a failure just hides the card.
    private func loadSuggestions() async {
        suggestions = (try? await api.merchantSuggestions()) ?? []
    }

    /// Loads the merchants matching the search and remembers them for the selection. A failure
    /// shows the failed state.
    private func loadList() async {
        if loaded.isEmpty { phase = .loading }
        let text = trimmedSearch
        do throws(APIError) {
            let list = try await api.merchantList(search: text)
            loaded = list
            for merchant in list { known[merchant.id] = merchant }
            loadedSearch = text
            phase = .loaded
        } catch {
            phase = .failed(String(localized: "merchants.error.load \(error.message)"))
        }
    }

    /// No merchants at all (not just none matching the search).
    var isEmpty: Bool { phase == .loaded && loaded.isEmpty && (loadedSearch ?? "").isEmpty }
    /// The search found nothing.
    var noMatches: Bool { phase == .loaded && loaded.isEmpty && !(loadedSearch ?? "").isEmpty }

    /// An entry count in words.
    /// - Parameter count: The number of entries.
    /// - Returns: The localized text.
    static func entriesText(_ count: Int) -> String {
        String(localized: "merchants.entries \(count)")
    }

    // MARK: Selection

    /// The selected merchants with their latest names and counts, by name.
    var chosen: [MerchantSummary] {
        selection.compactMap { known[$0] }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    var canMerge: Bool { chosen.count >= 2 && phase == .loaded && !isWorking }

    var mergeButtonTitle: String {
        chosen.count >= 2 ? String(localized: "merchants.merge.count \(chosen.count)") : String(localized: "merchants.merge")
    }

    var selectedText: String? {
        selection.isEmpty ? nil : String(localized: "merchants.selected \(selection.count)")
    }

    /// Selects nothing.
    func clearSelection() {
        selection = []
    }

    // MARK: Edit

    var showsEdit: Bool {
        get { editTarget != nil }
        set { if !newValue { endEdit() } }
    }

    var editTitle: String {
        String(localized: "merchants.edit.title \(editTarget?.name ?? "")")
    }

    /// The row's Edit (or the selected row's, from the toolbar): opens the sheet.
    /// - Parameter id: The merchant; an unknown one does nothing.
    func beginEdit(_ id: String) {
        guard let merchant = known[id] ?? loaded.first(where: { $0.id == id }) else { return }
        editTarget = merchant
        renameText = merchant.name
        renameError = nil
        let entries = SearchViewModel(api: api, merchantID: id)
        entries.onEntriesChanged = { [weak self] in
            self?.onEntriesChanged()
            Task { await self?.load() }
        }
        self.entries = entries
    }

    var canEditSelection: Bool { selection.count == 1 && !isWorking }

    /// The toolbar's Edit: the one selected merchant.
    func editSelected() {
        guard canEditSelection, let id = selection.first else { return }
        beginEdit(id)
    }

    /// Clears the name field's error once it is edited.
    func renameEdited() {
        renameError = nil
    }

    /// Closes the sheet. A name that wasn't saved is dropped.
    func endEdit() {
        editTarget = nil
        entries = nil
        renameError = nil
    }

    /// Saves the typed name and reloads the lists and the other screens; the sheet stays open. An
    /// unchanged name saves nothing; a refused one shows the reason.
    func commitRename() async {
        guard let target = editTarget, !isWorking else { return }
        let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
        if let problem = Self.nameProblem(name) {
            renameError = problem
            return
        }
        guard name != target.name else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            _ = try await api.renameMerchant(id: target.id, name: name)
            // Unless the sheet was closed meanwhile.
            if editTarget?.id == target.id { editTarget?.name = name }
            statusMessage = String(localized: "merchants.renamed \(name)")
            errorMessage = nil
            await load()
            await entries?.runSearch()
            onChange()
        } catch {
            renameError = error.code == "name_taken" ? String(localized: "merchants.error.nameTaken") : error.message
        }
    }

    // MARK: Merge

    /// Opens the merge sheet, keeping the name of the merchant with the most entries.
    func beginMerge() {
        guard canMerge, let most = mostUsed else { return }
        mergeChoice = .existing(most.id)
        mergeNewName = ""
        mergeError = nil
        showsMerge = true
    }

    // MARK: Similar names

    /// Opens the merge sheet on a suggested pair.
    /// - Parameter pair: The pair; it replaces the selection.
    func beginMerge(_ pair: MerchantSuggestion) {
        guard !isWorking else { return }
        for merchant in [pair.first, pair.second] { known[merchant.id] = merchant }
        selection = Set(pair.ids)
        beginMerge()
    }

    /// Hides a suggested pair for good and reloads the suggestions.
    /// - Parameter pair: The pair.
    func dismiss(_ pair: MerchantSuggestion) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await api.dismissMerchantSuggestion(ids: pair.ids)
            suggestions.removeAll { $0.id == pair.id }
            errorMessage = nil
        } catch {
            statusMessage = nil
            errorMessage = String(localized: "merchants.suggestions.error \(error.message)")
        }
        await loadSuggestions()
    }

    /// Closes the merge sheet without merging.
    func cancelMerge() {
        showsMerge = false
        mergeError = nil
    }

    private var mostUsed: MerchantSummary? {
        chosen.max { $0.entryCount < $1.entryCount }
    }

    /// The merchant whose row is kept: the chosen name's, or for a new name the most used.
    var mergeKeptID: String? {
        switch mergeChoice {
        case .existing(let id): id
        case .newName: mostUsed?.id
        }
    }

    var mergeKeptName: String {
        switch mergeChoice {
        case .existing(let id): known[id]?.name ?? ""
        case .newName: mergeNewName.trimmingCharacters(in: .whitespacesAndNewlines)
        }
    }

    /// Entries that change merchant: every selected merchant's but the kept one's.
    var mergeChangeCount: Int {
        chosen.filter { $0.id != mergeKeptID }.reduce(0) { $0 + $1.entryCount }
    }

    var mergeOptions: [MergeOption] {
        chosen.map { MergeOption(id: $0.id, label: String(localized: "merchants.merge.option \($0.name) \(Self.entriesText($0.entryCount))")) }
    }

    var mergeTitle: String { String(localized: "merchants.merge.title \(chosen.count)") }

    var mergeDetail: String {
        String(localized: "merchants.merge.detail \(chosen.map(\.name).formatted(.list(type: .and)))")
    }

    /// What the confirmation says will happen.
    var mergeSummary: String {
        mergeKeptName.isEmpty ? String(localized: "merchants.merge.needsName")
            : String(localized: "merchants.merge.summary \(Self.entriesText(mergeChangeCount)) \(mergeKeptName)")
    }

    var canConfirmMerge: Bool {
        chosen.count >= 2 && Self.nameProblem(mergeKeptName) == nil && !isWorking
    }

    /// Clears the merge sheet's error once the name is edited.
    func mergeEdited() {
        mergeError = nil
    }

    /// Merges the selected merchants into the chosen name, moving their entries. Success clears the
    /// selection, offers Undo and reloads; a failure keeps the sheet open with the reason.
    func confirmMerge() async {
        let chosen = chosen
        guard canConfirmMerge, let keptID = mergeKeptID else { return }
        let ids = [keptID] + chosen.map(\.id).filter { $0 != keptID }
        let name = mergeKeptName
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            let result = try await api.mergeMerchants(ids: ids, name: name)
            showsMerge = false
            selection = []
            for id in ids.dropFirst() { known[id] = nil }
            statusMessage = nil
            mergeUndo = (result.undoID, String(localized: "merchants.merged \(ids.count) \(result.merchant.name) \(Self.entriesText(result.entriesChanged))"))
            errorMessage = nil
            await load()
            onChange()
        } catch {
            mergeError = error.code == "name_taken" ? String(localized: "merchants.error.mergeNameTaken") : error.message
        }
    }

    // MARK: Undo merge

    /// The offer stays after a failure that a retry can fix.
    func undoMerge() async {
        guard let target = mergeUndo, !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            let result = try await api.undoMerchantMerge(id: target.id)
            mergeUndo = nil
            errorMessage = nil
            statusMessage = String(localized: "merchants.mergeUndone \(Self.entriesText(result.entriesChanged))")
            await load()
            onChange()
        } catch {
            statusMessage = nil
            switch error.code {
            case "restore_expired", "not_found":
                mergeUndo = nil
                errorMessage = String(localized: "merchants.error.undoExpired")
            case "name_taken":
                errorMessage = String(localized: "merchants.error.undoNameTaken")
            default:
                errorMessage = String(localized: "merchants.error.undo \(error.message)")
            }
        }
    }

    /// Drops the Undo offer. The merge stays.
    func dismissMergeUndo() {
        mergeUndo = nil
    }

    // MARK: Delete

    /// Only a merchant no entry or template item uses can be deleted.
    /// - Parameter merchant: The merchant.
    /// - Returns: True when nothing uses it.
    static func canDelete(_ merchant: MerchantSummary) -> Bool { !merchant.isInUse }

    /// Why Delete is off for a merchant in use, or nil when it can be deleted.
    /// - Parameter merchant: The merchant.
    /// - Returns: The localized reason, or nil.
    static func deleteHelp(_ merchant: MerchantSummary) -> String? {
        merchant.isInUse ? String(localized: "merchants.delete.inUse") : nil
    }

    var showsDelete: Bool {
        get { deleteTarget != nil }
        set { if !newValue { cancelDelete() } }
    }

    /// Opens the delete confirmation, unless something uses the merchant.
    /// - Parameter id: The merchant.
    func requestDelete(_ id: String) {
        guard !isWorking, let merchant = known[id] ?? loaded.first(where: { $0.id == id }),
              Self.canDelete(merchant) else { return }
        deleteTarget = merchant
    }

    /// Closes the delete confirmation without deleting.
    func cancelDelete() {
        deleteTarget = nil
    }

    var deleteTitle: String {
        String(localized: "merchants.delete.title \(deleteTarget?.name ?? "")")
    }

    /// Names the saved trends that go with it, if any.
    var deleteMessage: String {
        let trends = deleteTarget?.savedTrendCount ?? 0
        return trends == 0 ? String(localized: "merchants.delete.message")
            : String(localized: "merchants.delete.message.trends \(trends)")
    }

    /// Takes what the dialog showed: it clears the pending value as it closes, before a task runs this.
    /// Deletes the merchant, then reloads the list and the other screens, also after a failure.
    /// - Parameter target: The merchant the dialog named; nil uses `deleteTarget`.
    func confirmDelete(_ target: MerchantSummary? = nil) async {
        guard let target = target ?? deleteTarget, !isWorking else { return }
        deleteTarget = nil
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await api.deleteMerchant(id: target.id)
            selection.remove(target.id)
            known[target.id] = nil
            statusMessage = String(localized: "merchants.deleted \(target.name)")
            errorMessage = nil
        } catch {
            statusMessage = nil
            errorMessage = error.code == "merchant_in_use" ? String(localized: "merchants.error.inUse")
                : String(localized: "merchants.error.delete \(error.message)")
        }
        await load()
        onChange()
    }

    /// Clears the error and the confirmation.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
    }

    /// Checks a name before it is sent; templates use it too.
    /// - Parameter name: The trimmed name.
    /// - Returns: A localized message for an empty or too long name, or nil when it is fine.
    static func nameProblem(_ name: String) -> String? {
        if name.isEmpty { return String(localized: "categories.error.nameRequired") }
        if name.count > FieldLimits.name { return String(localized: "categories.error.nameTooLong \(FieldLimits.name)") }
        return nil
    }
}
