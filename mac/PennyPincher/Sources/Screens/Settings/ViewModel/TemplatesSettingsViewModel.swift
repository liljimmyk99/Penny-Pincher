import Foundation
import Observation

/// Settings › Templates (root §6.15): the list with item counts and when each
/// was last edited; rename, duplicate, set default, and delete. Delete happens at once
/// and offers Undo instead of asking first (§10, #247). Items are edited on the
/// Templates screen.
@MainActor
@Observable
final class TemplatesSettingsViewModel {
    @ObservationIgnored private let api: TemplatesAPI
    let accountID: String
    /// The Templates screen and the new-month offer read the same list.
    @ObservationIgnored var onChange: () -> Void = {}
    /// "Open template editor": the main window's Templates screen.
    @ObservationIgnored var openEditor: () -> Void = {}

    private(set) var phase: LoadPhase = .loading
    private(set) var templates: [TemplateSummary] = []
    private(set) var isWorking = false
    private(set) var errorMessage: String?
    private(set) var statusMessage: String?
    /// The template just deleted: the banner offers Undo while it is set.
    private(set) var deleted: DeletedTemplate?

    // Rename
    private(set) var renameTarget: TemplateSummary?
    var renameText = ""
    private(set) var renameError: String?

    /// Creates the view model; nothing loads until `load()`.
    /// - Parameters:
    ///   - api: Reads and changes the templates.
    ///   - accountID: The account it belongs to; another account gets a new one.
    init(api: TemplatesAPI, accountID: String) {
        self.api = api
        self.accountID = accountID
    }

    /// Loads the templates. A failure replaces the list only when there is none yet.
    func load() async {
        if templates.isEmpty { phase = .loading }
        do throws(APIError) {
            templates = try await api.templates()
            phase = .loaded
        } catch {
            if templates.isEmpty { phase = .failed(error.message) } else { errorMessage = error.message }
        }
    }

    var isEmpty: Bool { phase == .loaded && templates.isEmpty }

    var rows: [TemplateSettingsRow] {
        templates.map { template in
            TemplateSettingsRow(
                id: template.id, name: template.name, isDefault: template.isDefault,
                itemsText: String(localized: "settings.templates.items \(template.itemCount)"),
                editedText: template.updatedAt.formatted(date: .abbreviated, time: .omitted))
        }
    }

    // MARK: Default

    /// Makes a template the default. Does nothing when it already is.
    /// - Parameter id: The template.
    func setDefault(_ id: String) async {
        guard let template = templates.first(where: { $0.id == id }), !template.isDefault, !isWorking else { return }
        await work { () async throws(APIError) in
            _ = try await api.setDefaultTemplate(id: id)
            try await reload()
            statusMessage = String(localized: "settings.templates.defaultSet \(template.name)")
        } failure: { error in
            String(localized: "settings.templates.error.default \(error.message)")
        }
    }

    // MARK: Duplicate

    /// Copies a template with its items; the copy isn't the default.
    /// - Parameter id: The template.
    func duplicate(_ id: String) async {
        guard let template = templates.first(where: { $0.id == id }), !isWorking else { return }
        await work { () async throws(APIError) in
            let copy = try await api.duplicateTemplate(id: id)
            try await reload()
            statusMessage = String(localized: "settings.templates.duplicated \(copy.name)")
        } failure: { error in
            String(localized: "settings.templates.error.duplicate \(template.name) \(error.message)")
        }
    }

    // MARK: Delete and Undo

    /// No confirmation: deletes at once and offers Undo.
    /// - Parameter id: The template.
    func delete(_ id: String) async {
        guard let template = templates.first(where: { $0.id == id }), !isWorking else { return }
        await work { () async throws(APIError) in
            try await api.deleteTemplate(id: id)
            deleted = DeletedTemplate(id: template.id, name: template.name)
            statusMessage = nil
            try await reload()
        } failure: { error in
            String(localized: "settings.templates.error.delete \(template.name) \(error.message)")
        }
    }

    var deletedMessage: String? {
        deleted.map { String(localized: "settings.templates.deleted \($0.name)") }
    }

    /// Brings the deleted template back. The offer is gone after one try, also when it fails.
    func undoDelete() async {
        guard let target = deleted else { return }
        deleted = nil
        await work { () async throws(APIError) in
            let restored = try await api.restoreTemplate(id: target.id)
            try await reload()
            statusMessage = String(localized: "settings.templates.restored \(restored.name)")
        } failure: { error in
            error.code == "restore_expired"
                ? String(localized: "settings.templates.error.restoreExpired \(target.name)")
                : String(localized: "settings.templates.error.restore \(target.name) \(error.message)")
        }
    }

    /// Drops the Undo offer. The template stays deleted.
    func dismissDeleted() {
        deleted = nil
    }

    // MARK: Rename

    var showsRename: Bool {
        get { renameTarget != nil }
        set { if !newValue { cancelRename() } }
    }

    var renameTitle: String {
        String(localized: "settings.templates.rename.title \(renameTarget?.name ?? "")")
    }

    /// Opens the rename field with the template's name.
    /// - Parameter id: The template.
    func beginRename(_ id: String) {
        guard let template = templates.first(where: { $0.id == id }) else { return }
        renameTarget = template
        renameText = template.name
        renameError = nil
    }

    /// Clears the rename field's error once it is edited.
    func renameEdited() {
        renameError = nil
    }

    /// Closes the rename field without saving.
    func cancelRename() {
        renameTarget = nil
        renameError = nil
    }

    /// Saves the typed name. An unchanged name just closes the field; a refused one keeps it open
    /// with the reason.
    func commitRename() async {
        guard let target = renameTarget, !isWorking else { return }
        let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
        if let problem = MerchantsSettingsViewModel.nameProblem(name) {
            renameError = problem
            return
        }
        guard name != target.name else {
            cancelRename()
            return
        }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            _ = try await api.renameTemplate(id: target.id, name: name)
            renameTarget = nil
            try await reload()
        } catch {
            renameError = error.code == "name_taken" ? String(localized: "templates.error.nameTaken") : error.message
        }
    }

    /// Clears the error and the confirmation.
    func dismissMessages() {
        errorMessage = nil
        statusMessage = nil
    }

    // MARK: Private

    /// Loads the templates again and tells the other screens.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    private func reload() async throws(APIError) {
        templates = try await api.templates()
        phase = .loaded
        onChange()
    }

    /// Runs one action at a time and shows its error. Does nothing while another is running.
    /// - Parameters:
    ///   - action: The action.
    ///   - failure: Words its error.
    private func work(_ action: () async throws(APIError) -> Void, failure: (APIError) -> String) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        do throws(APIError) {
            try await action()
            errorMessage = nil
        } catch {
            errorMessage = failure(error)
            statusMessage = nil
        }
    }
}
