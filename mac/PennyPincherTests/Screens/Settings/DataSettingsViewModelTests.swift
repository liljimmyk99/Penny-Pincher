import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings › Data")
struct DataSettingsViewModelTests {
    let api = Fixture.ledger { state in
        state.expenses = [Fixture.expense("e1", "2026-10-02", 1_000), Fixture.expense("e2", "2026-10-03", 2_000)]
        state.templates = [Fixture.template()]
        state.importHistory = [ImportFixtures.summary(.completed, entries: 10)]
    }

    /// The Data section on the suite's API; saving an export always works.
    /// - Returns: The view model and a count of the reloads it asked for.
    private func make() -> (DataSettingsViewModel, Counter) {
        let viewModel = DataSettingsViewModel(api: api, accountID: "u1",
                                              exporter: ExportViewModel(api: api, saver: FileSaver { _ in true }))
        let reloads = Counter()
        viewModel.onDataDeleted = { reloads.count += 1 }
        return (viewModel, reloads)
    }

    @Test("Delete all needs exactly DELETE")
    func typedConfirmation() async {
        let (viewModel, reloads) = make()
        viewModel.requestDeleteAll()
        #expect(viewModel.showsDeleteAll && !viewModel.canDeleteAll)
        for typed in ["delete", "DELETE ", " DELETE", "DELET"] {
            viewModel.deleteConfirmText = typed
            #expect(!viewModel.canDeleteAll)
            await viewModel.deleteAll()
        }
        #expect(!api.calls.contains("deleteAllData"))

        viewModel.deleteConfirmText = "DELETE"
        #expect(viewModel.canDeleteAll)
        await viewModel.deleteAll()
        #expect(api.with { $0.deleteAllConfirms } == ["DELETE"])
        #expect(!viewModel.showsDeleteAll && viewModel.deleteConfirmText.isEmpty)
        #expect(viewModel.statusMessage == "Deleted 2 expenses, 1 template, and 1 import.")
        #expect(reloads.count == 1)
    }

    @Test("A running import refuses it with a clear reason")
    func importInProgress() async {
        let (viewModel, reloads) = make()
        api.with { $0.failures["deleteAllData"] = .code("import_in_progress", status: 409) }
        viewModel.requestDeleteAll()
        viewModel.deleteConfirmText = "DELETE"
        await viewModel.deleteAll()
        #expect(viewModel.showsDeleteAll)
        #expect(viewModel.deleteError == "An import is running. Cancel it or wait for it to finish, then try again.")
        #expect(reloads.count == 0)
    }

    @Test("Summary of what was deleted", arguments: [
        (DeleteAllDataResult(expenses: 0, incomeEntries: 0, templates: 0, merchants: 0, savedTrends: 0, imports: 0),
         "There was nothing to delete."),
        (DeleteAllDataResult(expenses: 1, incomeEntries: 3, templates: 0, merchants: 2, savedTrends: 1, imports: 0),
         "Deleted 1 expense, 3 income entries, and 2 merchants."),
    ])
    func summary(result: DeleteAllDataResult, text: String) {
        #expect(DataSettingsViewModel.summary(result) == text)
    }

    @Test("Export saves the file and says so")
    func export() async {
        let (viewModel, _) = make()
        viewModel.exporter.format = .csv
        await viewModel.export()
        #expect(api.with { $0.exportFormats } == [.csv])
        #expect(viewModel.statusMessage == "Export saved.")
    }
}
