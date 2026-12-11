import Foundation
import Observation

/// Settings › Data (root §6.15): export, the way into the import (template
/// download and the Import screen), import history with Undo batch, and the
/// danger zone's "Delete all data", which needs `DELETE` typed.
@MainActor
@Observable
final class DataSettingsViewModel {
    static let confirmWord = "DELETE"

    @ObservationIgnored private let api: SettingsAPI
    let accountID: String
    let exporter: ExportViewModel
    /// The main window's import: its history, template download and Undo.
    let importer: ImportViewModel
    /// Opens the main window's Import screen.
    @ObservationIgnored var openImport: () -> Void = {}
    /// Every screen that shows entries reloads after Delete all data.
    @ObservationIgnored var onDataDeleted: () async -> Void = {}

    private(set) var statusMessage: String?
    /// The import history's first load.
    private(set) var historyPhase: LoadPhase = .loading

    // Danger zone
    var showsDeleteAll = false
    var deleteConfirmText = ""
    private(set) var isDeleting = false
    private(set) var deleteError: String?

    init(api: SettingsAPI, accountID: String, exporter: ExportViewModel, importer: ImportViewModel) {
        self.api = api
        self.accountID = accountID
        self.exporter = exporter
        self.importer = importer
    }

    func load() async {
        if importer.history.isEmpty { historyPhase = .loading }
        await importer.load()
        if let message = importer.errorMessage, importer.history.isEmpty {
            historyPhase = .failed(message)
            importer.dismissMessage()
        } else {
            historyPhase = .loaded
        }
    }

    /// A message from the importer (template saved, import undone, or a failure).
    var importMessage: String? { importer.errorMessage ?? importer.statusMessage }
    var importMessageIsError: Bool { importer.errorMessage != nil }

    // MARK: Export and import

    func export() async {
        statusMessage = nil
        if await exporter.export() { statusMessage = String(localized: "settings.data.exported") }
    }

    func downloadTemplate() async {
        await importer.downloadTemplate()
    }

    func showImport() {
        openImport()
    }

    var history: [ImportSummary] { importer.history }

    func askUndo(_ summary: ImportSummary) {
        importer.askUndo(summary)
    }

    func undoImport() async {
        await importer.undo()
        await onDataDeleted()
    }

    func cancelUndo() {
        importer.undoCandidate = nil
    }

    func dismissMessages() {
        statusMessage = nil
        importer.dismissMessage()
    }

    // MARK: Delete all data

    /// Only exactly `DELETE` (case and spaces count) enables the button.
    var canDeleteAll: Bool { deleteConfirmText == Self.confirmWord && !isDeleting }

    func requestDeleteAll() {
        deleteConfirmText = ""
        deleteError = nil
        showsDeleteAll = true
    }

    func cancelDeleteAll() {
        guard !isDeleting else { return }
        showsDeleteAll = false
        deleteConfirmText = ""
        deleteError = nil
    }

    func confirmEdited() {
        deleteError = nil
    }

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
