import Foundation
import Observation

/// Settings › Data (root §6.15): export and the danger zone's "Delete all data",
/// which needs `DELETE` typed. Import and its history are on the Import screen.
@MainActor
@Observable
final class DataSettingsViewModel {
    static let confirmWord = "DELETE"

    @ObservationIgnored private let api: SettingsAPI
    let accountID: String
    let exporter: ExportViewModel
    /// Every screen that shows entries reloads after Delete all data.
    @ObservationIgnored var onDataDeleted: () async -> Void = {}

    private(set) var statusMessage: String?
    // Danger zone
    var showsDeleteAll = false
    var deleteConfirmText = ""
    private(set) var isDeleting = false
    private(set) var deleteError: String?

    /// Creates the view model.
    /// - Parameters:
    ///   - api: Deletes the data.
    ///   - accountID: The account it belongs to; another account gets a new one.
    ///   - exporter: Fetches and saves the export.
    init(api: SettingsAPI, accountID: String, exporter: ExportViewModel) {
        self.api = api
        self.accountID = accountID
        self.exporter = exporter
    }

    // MARK: Export

    /// Exports the entries; shows a message only when the file was written.
    func export() async {
        statusMessage = nil
        if await exporter.export() { statusMessage = String(localized: "settings.data.exported") }
    }

    /// Clears the last action's message.
    func dismissMessages() {
        statusMessage = nil
    }

    // MARK: Delete all data

    /// Only exactly `DELETE` (case and spaces count) enables the button.
    var canDeleteAll: Bool { deleteConfirmText == Self.confirmWord && !isDeleting }

    /// Opens the confirmation with an empty field.
    func requestDeleteAll() {
        deleteConfirmText = ""
        deleteError = nil
        showsDeleteAll = true
    }

    /// Closes the confirmation, unless the delete is already running.
    func cancelDeleteAll() {
        guard !isDeleting else { return }
        showsDeleteAll = false
        deleteConfirmText = ""
        deleteError = nil
    }

    /// Clears the confirmation's error once the field is edited.
    func confirmEdited() {
        deleteError = nil
    }

    /// Deletes every entry, template, merchant and import, then reloads the other screens. Does
    /// nothing until `DELETE` is typed; refused while an import is running.
    func deleteAll() async {
        guard canDeleteAll else { return }
        isDeleting = true
        deleteError = nil
        defer { isDeleting = false }
        do throws(APIError) {
            let result = try await api.deleteAllData(confirm: deleteConfirmText)
            showsDeleteAll = false
            deleteConfirmText = ""
            statusMessage = Self.summary(result)
            await onDataDeleted()
        } catch {
            deleteError = error.code == "import_in_progress"
                ? String(localized: "settings.data.error.importRunning") : error.message
        }
    }

    /// "Deleted 12 expenses, 3 income entries and 1 template."
    /// - Parameter result: How many of each were deleted.
    /// - Returns: The localized text, without the zeros; says so when nothing was deleted.
    static func summary(_ result: DeleteAllDataResult) -> String {
        let parts: [String] = [
            result.expenses > 0 ? String(localized: "settings.data.count.expenses \(result.expenses)") : nil,
            result.incomeEntries > 0 ? String(localized: "settings.data.count.income \(result.incomeEntries)") : nil,
            result.templates > 0 ? String(localized: "settings.data.count.templates \(result.templates)") : nil,
            result.merchants > 0 ? String(localized: "settings.data.count.merchants \(result.merchants)") : nil,
            result.imports > 0 ? String(localized: "settings.data.count.imports \(result.imports)") : nil,
        ].compactMap { $0 }
        guard !parts.isEmpty else { return String(localized: "settings.data.deleted.nothing") }
        return String(localized: "settings.data.deleted \(parts.formatted(.list(type: .and)))")
    }
}
