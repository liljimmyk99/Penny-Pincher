import Foundation
import Observation

/// Settings › Categories & income (web/AGENTS.md): reorder by drag or from the
/// keyboard, rename inline, recolour, add, and delete with a confirmation.
/// "Other" can't be renamed or deleted in either list; the "Other" category can
/// still be recoloured and moved. A source with entries can only be renamed.
@MainActor
@Observable
final class CategoriesViewModel {
    private(set) var phase: LoadPhase = .loading
    private(set) var categories: [ExpenseCategory] = []
    private(set) var sources: [IncomeSource] = []
    private(set) var labels: [SpendingLabel] = []
    var newLabelName = ""
    private(set) var addLabelError: String?
    var pendingLabelDelete: SpendingLabel?
    private var categoryStats: [String: CategoryStats] = [:]
    private var sourceStats: [String: IncomeSourceStats] = [:]

    /// The row being renamed, and what is typed.
    private(set) var renaming: ManagedItemID?
    var renameText = ""
    private(set) var renameError: String?

    var newCategoryName = ""
    var newSourceName = ""
    private(set) var addCategoryError: String?
    private(set) var addSourceError: String?

    /// Drives the delete confirmation dialog.
    var pendingDelete: DeleteRequest?
    /// A failed reorder or delete.
    private(set) var errorMessage: String?
    /// A brief confirmation, such as what a delete moved to Other.
    private(set) var statusMessage: String?
    private(set) var isSaving = false
    /// The category just deleted: the banner offers Undo while it is set.
    private(set) var deleted: DeletedCategory?
    /// The category whose colour palette is open.
    var colorPickerFor: String?

    let year: Int
    @ObservationIgnored private let api: CategoriesAPI

    /// Creates the view model; the year of the figures is fixed here.
    /// - Parameters:
    ///   - api: Reads and changes the categories and sources.
    ///   - today: Today as `YYYY-MM-DD`; its year is the one the money columns cover.
    init(api: CategoriesAPI, today: String = CalendarDate.today()) {
        self.api = api
        year = CalendarDate.year(of: today)
    }

    // MARK: Loading

    /// Loads both lists and their figures. Everything changes together or, on a failure, nothing
    /// does and the failed state shows.
    func load() async {
        if categories.isEmpty { phase = .loading }
        do throws(APIError) {
            let categories = try await api.categories()
            let categoryStats = try await api.categoryStats(year: year)
            let sources = try await api.incomeSources()
            let sourceStats = try await api.incomeSourceStats(year: year)
            labels = try await api.labels()
            self.categories = categories
            self.sources = sources
            self.categoryStats = Dictionary(categoryStats.map { ($0.categoryID, $0) }, uniquingKeysWith: { a, _ in a })
            self.sourceStats = Dictionary(sourceStats.map { ($0.incomeSourceID, $0) }, uniquingKeysWith: { a, _ in a })
            phase = .loaded
        } catch {
            phase = .failed(error.message)
        }
    }

    // MARK: Display

    var eyebrow: String { String(localized: "categories.eyebrow \(String(year))") }

    var categoryRows: [ManagedRow] {
        // Every category moves, "Other" included (it only can't be renamed or deleted).
        categories.enumerated().map { index, category in
            let stats = categoryStats[category.id]
            return ManagedRow(
                id: category.id,
                name: category.name,
                columns: [String(stats?.entryCount ?? 0), Money.format(stats?.yearTotalCents ?? 0)],
                badges: [RowBadge.saving].filter { _ in category.isSaving } + [RowBadge.locked].filter { _ in category.isProtected },
                isLocked: category.isProtected,
                lockedHelp: category.isProtected ? "categories.locked.category" : nil,
                isPinned: false,
                canDelete: !category.isProtected,
                deleteHelp: nil,
                canMoveUp: index > 0,
                canMoveDown: index < categories.count - 1,
                swatch: category.isSaving ? .saving : .color(category.color)
            )
        }
    }

    var sourceRows: [ManagedRow] {
        let movable = sources.filter { !$0.isProtected }
        return sources.map { source in
            let stats = sourceStats[source.id]
            let index = movable.firstIndex(of: source)
            let entries = stats?.entryCount ?? 0
            let canDelete = !source.isProtected && !source.hasEntries && entries == 0
            return ManagedRow(
                id: source.id,
                name: source.name,
                columns: [
                    String(entries),
                    Money.format(stats?.yearGrossCents ?? 0),
                    Money.format(stats?.yearNetCents ?? 0),
                    TaxRate.format(grossTaxableCents: stats?.yearGrossTaxableCents ?? 0, netCents: stats?.yearNetCents ?? 0),
                ],
                badges: source.isProtected ? [.locked] : [],
                isLocked: source.isProtected,
                lockedHelp: source.isProtected ? "sources.locked" : nil,
                isPinned: source.isProtected,
                canDelete: canDelete,
                deleteHelp: canDelete || source.isProtected ? nil : "sources.delete.hasEntries",
                canMoveUp: index.map { $0 > 0 } ?? false,
                canMoveDown: index.map { $0 < movable.count - 1 } ?? false,
                swatch: nil
            )
        }
    }

    /// Tells whether a row shows its rename field.
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row's id.
    /// - Returns: True for the row being renamed.
    func isRenaming(_ kind: ManagedKind, _ id: String) -> Bool {
        renaming == ManagedItemID(kind: kind, id: id)
    }

    // MARK: Rename

    /// Opens the rename field with the current name. Does nothing for "Other".
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row's id.
    func beginRename(_ kind: ManagedKind, _ id: String) {
        guard let name = name(kind, id), !isLocked(kind, id) else { return }
        renaming = ManagedItemID(kind: kind, id: id)
        renameText = name
        renameError = nil
    }

    /// Closes the rename field without saving.
    func cancelRename() {
        renaming = nil
        renameError = nil
    }

    /// Saves the typed name. An unchanged name just closes the field; a refused one keeps it open
    /// with the reason.
    func commitRename() async {
        guard let target = renaming, !isSaving else { return }
        let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
        if let problem = nameProblem(name) {
            renameError = problem
            return
        }
        guard name != self.name(target.kind, target.id) else {
            cancelRename()
            return
        }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            switch target.kind {
            case .category:
                let updated = try await api.renameCategory(id: target.id, name: name)
                if let index = categories.firstIndex(where: { $0.id == target.id }) { categories[index] = updated }
            case .source:
                let updated = try await api.renameIncomeSource(id: target.id, name: name)
                if let index = sources.firstIndex(where: { $0.id == target.id }) { sources[index] = updated }
            }
            renaming = nil
            renameError = nil
        } catch {
            renameError = error.message
        }
    }

    // MARK: Colour

    /// Opens a category's palette. Saving has none.
    /// - Parameter id: The category.
    func openColorPicker(_ id: String) {
        guard let category = categories.first(where: { $0.id == id }), !category.isSaving else { return }
        colorPickerFor = id
    }

    /// Saves a palette colour, or nil (automatic), at once; a failure puts the old one back.
    /// "Other" may be recoloured; Saving always keeps its own colour.
    /// - Parameters:
    ///   - id: The category.
    ///   - color: `#RRGGBB`, or nil for automatic.
    func recolor(_ id: String, to color: String?) async {
        colorPickerFor = nil
        guard let index = categories.firstIndex(where: { $0.id == id }), !categories[index].isSaving,
              categories[index].color?.lowercased() != color?.lowercased() else { return }
        let previous = categories[index]
        categories[index].color = color
        do throws(APIError) {
            let updated = try await api.recolorCategory(id: id, color: color)
            if let at = categories.firstIndex(where: { $0.id == id }) { categories[at] = updated }
            errorMessage = nil
        } catch {
            if let at = categories.firstIndex(where: { $0.id == id }) { categories[at] = previous }
            errorMessage = String(localized: "categories.error.color \(error.message)")
        }
    }

    /// The swatch's accessibility label: the category and its colour.
    /// - Parameter id: The category.
    /// - Returns: The localized label.
    func colorLabel(_ id: String) -> String {
        let category = categories.first { $0.id == id }
        return String(localized: "categories.color.accessibility \(category?.name ?? "") \(CategoryColor.name(of: category?.color))")
    }

    /// Tells whether a category's palette is open.
    /// - Parameter id: The category.
    /// - Returns: True when it is.
    func colorPickerPresented(_ id: String) -> Bool { colorPickerFor == id }

    // MARK: Add

    /// Adds a category with the typed name and reloads. A problem shows under the field and keeps
    /// the text.
    func addCategory() async {
        let name = newCategoryName.trimmingCharacters(in: .whitespacesAndNewlines)
        if let problem = nameProblem(name) {
            addCategoryError = problem
            return
        }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            _ = try await api.createCategory(name: name)
            newCategoryName = ""
            addCategoryError = nil
            await load()
        } catch {
            addCategoryError = error.message
        }
    }

    /// Adds an income source with the typed name and reloads. A problem shows under the field and
    /// keeps the text.
    func addSource() async {
        let name = newSourceName.trimmingCharacters(in: .whitespacesAndNewlines)
        if let problem = nameProblem(name) {
            addSourceError = problem
            return
        }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            _ = try await api.createIncomeSource(name: name)
            newSourceName = ""
            addSourceError = nil
            await load()
        } catch {
            addSourceError = error.message
        }
    }

    // MARK: Delete

    /// Opens the confirmation. "Other" and sources with entries can't be deleted.
    /// A category's dialog says how many entries and how much money move to "Other".
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row's id.
    func requestDelete(_ kind: ManagedKind, _ id: String) {
        switch kind {
        case .category:
            guard let category = categories.first(where: { $0.id == id }), !category.isProtected else { return }
            let stats = categoryStats[id]
            let count = stats?.entryCount ?? 0
            let amount = Money.format(stats?.totalCents ?? 0)
            let moves: String = switch count {
            case 0: String(localized: "categories.delete.moves.none")
            case 1: String(localized: "categories.delete.moves.one \(amount)")
            default: String(localized: "categories.delete.moves.many \(count) \(amount)")
            }
            pendingDelete = DeleteRequest(
                item: ManagedItemID(kind: .category, id: id),
                title: String(localized: "categories.delete.title \(category.name)"),
                message: moves + " " + String(localized: "categories.delete.templates \(category.name)"),
                confirmTitle: String(localized: "categories.delete.confirm")
            )
        case .source:
            guard let row = sourceRows.first(where: { $0.id == id }), row.canDelete else { return }
            pendingDelete = DeleteRequest(
                item: ManagedItemID(kind: .source, id: id),
                title: String(localized: "sources.delete.title \(row.name)"),
                message: String(localized: "sources.delete.message"),
                confirmTitle: String(localized: "sources.delete.confirm")
            )
        }
    }

    /// Takes what the dialog showed: it clears the pending value as it closes, before a task runs this.
    /// Deletes it and reloads; a category then offers Undo. A failure sets `errorMessage`.
    /// - Parameter request: What the dialog asked about; nil uses `pendingDelete`.
    func confirmDelete(_ request: DeleteRequest? = nil) async {
        guard let request = request ?? pendingDelete else { return }
        pendingDelete = nil
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            switch request.item.kind {
            case .category:
                let count = categoryStats[request.item.id]?.entryCount ?? 0
                try await api.deleteCategory(id: request.item.id)
                deleted = DeletedCategory(id: request.item.id, name: name(.category, request.item.id) ?? "",
                                          movedCount: count)
                statusMessage = nil
            case .source:
                try await api.deleteIncomeSource(id: request.item.id)
                statusMessage = String(localized: "sources.deleted")
            }
            errorMessage = nil
            await load()
        } catch {
            errorMessage = error.message
        }
    }

    // MARK: Undo

    var deletedMessage: String? {
        deleted.map {
            $0.movedCount == 0 ? String(localized: "categories.deleted")
                : String(localized: "categories.deleted.moved \($0.movedCount)")
        }
    }

    /// The offer stays after a failure that a retry can fix (such as renaming the namesake).
    func undoDelete() async {
        guard let target = deleted, !isSaving else { return }
        isSaving = true
        defer { isSaving = false }
        do throws(APIError) {
            let restored = try await api.restoreCategory(id: target.id)
            deleted = nil
            errorMessage = nil
            statusMessage = String(localized: "categories.restored \(restored.name)")
            await load()
        } catch {
            statusMessage = nil
            switch error.code {
            case "restore_expired":
                deleted = nil
                errorMessage = String(localized: "categories.error.restoreExpired \(target.name)")
            case "name_taken":
                errorMessage = String(localized: "categories.error.restoreNameTaken \(target.name)")
            default:
                if error.code == "not_found" { deleted = nil }
                errorMessage = String(localized: "categories.error.restore \(target.name) \(error.message)")
            }
        }
    }

    /// Drops the Undo offer. The category stays deleted.
    func dismissDeleted() {
        deleted = nil
    }

    // MARK: Reorder

    /// A drag in the list (`onMove`). "Other" keeps its place.
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - source: The dragged rows' places.
    ///   - destination: Where they were dropped, as `onMove` counts it.
    func move(_ kind: ManagedKind, from source: IndexSet, to destination: Int) async {
        guard let order = Reorder.applying(items(kind), from: source, to: destination) else { return }
        await save(kind, order: order)
    }

    /// Move Up / Move Down, for the keyboard and VoiceOver.
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row to move.
    ///   - offset: -1 for up, 1 for down, counted among the rows that can move.
    func move(_ kind: ManagedKind, _ id: String, by offset: Int) async {
        let movable = items(kind).filter { !$0.locked }
        guard let index = movable.firstIndex(where: { $0.id == id }),
              let order = Reorder.move(items(kind), id: id, toUnlockedIndex: index + offset) else { return }
        await save(kind, order: order)
    }

    /// Clears the error and the confirmation.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
    }

    // MARK: Private

    /// A list's rows for `Reorder`. Only the "Other" income source is locked in place.
    /// - Parameter kind: Category or income source.
    /// - Returns: The rows, in order.
    private func items(_ kind: ManagedKind) -> [Reorder.Item] {
        switch kind {
        case .category: categories.map { Reorder.Item(id: $0.id, locked: false) }
        case .source: sources.map { Reorder.Item(id: $0.id, locked: $0.isProtected) }
        }
    }

    /// Shows the new order at once, then saves it; a failure puts the old one back.
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - order: Every id in the new order.
    private func save(_ kind: ManagedKind, order: [String]) async {
        switch kind {
        case .category:
            let previous = categories
            categories = order.compactMap { id in previous.first { $0.id == id } }
            do throws(APIError) {
                categories = try await api.reorderCategories(ids: order)
                errorMessage = nil
            } catch {
                categories = previous
                errorMessage = error.message
            }
        case .source:
            let previous = sources
            sources = order.compactMap { id in previous.first { $0.id == id } }
            do throws(APIError) {
                sources = try await api.reorderIncomeSources(ids: order)
                errorMessage = nil
            } catch {
                sources = previous
                errorMessage = error.message
            }
        }
    }

    /// A row's name.
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row's id.
    /// - Returns: The name, or nil when the row is gone.
    private func name(_ kind: ManagedKind, _ id: String) -> String? {
        switch kind {
        case .category: categories.first { $0.id == id }?.name
        case .source: sources.first { $0.id == id }?.name
        }
    }

    /// Tells whether a row is the protected "Other".
    /// - Parameters:
    ///   - kind: Category or income source.
    ///   - id: The row's id.
    /// - Returns: True for "Other" and for a row that is gone.
    private func isLocked(_ kind: ManagedKind, _ id: String) -> Bool {
        switch kind {
        case .category: categories.first { $0.id == id }?.isProtected ?? true
        case .source: sources.first { $0.id == id }?.isProtected ?? true
        }
    }

    /// Checks a name before it is sent.
    /// - Parameter name: The trimmed name.
    /// - Returns: A localized message for an empty or too long name, or nil when it is fine.
    private func nameProblem(_ name: String) -> String? {
        if name.isEmpty { return String(localized: "categories.error.nameRequired") }
        if name.count > FieldLimits.name { return String(localized: "categories.error.nameTooLong \(FieldLimits.name)") }
        return nil
    }

    // MARK: Labels

    /// The add button: adds the typed label.
    func requestAddLabel() {
        Task { await addLabel() }
    }

    /// Return in a label's name field.
    /// - Parameters:
    ///   - id: The label.
    ///   - name: The typed name.
    func requestRenameLabel(_ id: String, to name: String) {
        Task { await renameLabel(id, to: name) }
    }

    /// The delete confirmation's button.
    /// - Parameter id: The label.
    func requestDeleteLabel(_ id: String) {
        Task { await deleteLabel(id) }
    }

    /// Adds the typed label and clears the field; a refusal shows under it.
    func addLabel() async {
        let name = newLabelName.trimmed
        guard !name.isEmpty else { return }
        addLabelError = nil
        do throws(APIError) {
            _ = try await api.createLabel(name: name)
            newLabelName = ""
            labels = try await api.labels()
        } catch {
            addLabelError = error.message
        }
    }

    /// Renames a label; an empty or unchanged name does nothing.
    /// - Parameters:
    ///   - id: The label.
    ///   - name: The new name.
    func renameLabel(_ id: String, to name: String) async {
        let name = name.trimmed
        guard !name.isEmpty, labels.first(where: { $0.id == id })?.name != name else { return }
        do throws(APIError) {
            _ = try await api.renameLabel(id: id, name: name)
            labels = try await api.labels()
        } catch {
            errorMessage = error.message
        }
    }

    /// Deletes a label; its expenses stay.
    /// - Parameter id: The label.
    func deleteLabel(_ id: String) async {
        pendingLabelDelete = nil
        do throws(APIError) {
            try await api.deleteLabel(id: id)
            labels = try await api.labels()
        } catch {
            errorMessage = error.message
        }
    }
}
