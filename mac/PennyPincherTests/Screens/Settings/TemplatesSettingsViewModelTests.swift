import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings › Templates")
struct TemplatesSettingsViewModelTests {
    let api = Fixture.ledger { state in
        state.templates = [Fixture.template("t1", name: "Typical"), Fixture.template("t2", name: "Lean", days: [])]
        state.defaultTemplateID = "t1"
    }

    /// A loaded view model on the suite's API.
    /// - Returns: The view model and a count of the changes it reported.
    private func loaded() async -> (TemplatesSettingsViewModel, Counter) {
        let viewModel = TemplatesSettingsViewModel(api: api, accountID: "u1")
        let changes = Counter()
        viewModel.onChange = { changes.count += 1 }
        await viewModel.load()
        return (viewModel, changes)
    }

    @Test("Lists each template with its item count and default")
    func rows() async {
        let (viewModel, _) = await loaded()
        #expect(viewModel.rows.map(\.name) == ["Lean", "Typical"])
        #expect(viewModel.rows.map(\.itemsText) == ["1 item", "3 items"])
        #expect(viewModel.rows.map(\.isDefault) == [false, true])
    }

    @Test("Set default makes exactly one the default")
    func setDefault() async {
        let (viewModel, changes) = await loaded()
        await viewModel.setDefault("t2")
        #expect(api.calls.contains("setDefaultTemplate:t2"))
        #expect(viewModel.rows.map(\.isDefault) == [true, false])
        #expect(viewModel.statusMessage == "“Lean” is now the default template.")
        #expect(changes.count == 1)

        // The default one has nothing to set.
        let calls = api.calls.count
        await viewModel.setDefault("t2")
        #expect(api.calls.count == calls)
    }

    @Test("Duplicate lists the copy, which is not the default")
    func duplicate() async {
        let (viewModel, changes) = await loaded()
        await viewModel.duplicate("t1")
        #expect(api.calls.contains("duplicateTemplate:t1"))
        #expect(viewModel.rows.map(\.name) == ["Lean", "Typical", "Typical copy"])
        #expect(viewModel.rows.map(\.isDefault) == [false, true, false])
        #expect(viewModel.statusMessage == "Duplicated as “Typical copy”.")
        #expect(changes.count == 1)
    }

    @Test("Delete happens at once and Undo restores it")
    func deleteAndUndo() async {
        let (viewModel, _) = await loaded()
        await viewModel.delete("t1")
        #expect(api.calls.contains("deleteTemplate:t1"))
        #expect(viewModel.rows.map(\.name) == ["Lean"])
        #expect(viewModel.deletedMessage == "Template “Typical” deleted.")

        await viewModel.undoDelete()
        #expect(api.calls.contains("restoreTemplate:t1"))
        #expect(viewModel.deletedMessage == nil)
        #expect(viewModel.rows.map(\.name) == ["Lean", "Typical"])
        #expect(viewModel.statusMessage == "Template “Typical” restored.")
    }

    @Test("Undo after the window says it can't be restored")
    func restoreExpired() async {
        let (viewModel, _) = await loaded()
        await viewModel.delete("t2")
        api.with { $0.failures["restoreTemplate:t2"] = .code("restore_expired", status: 409) }
        await viewModel.undoDelete()
        #expect(viewModel.errorMessage == "“Lean” can no longer be restored.")
        #expect(viewModel.deletedMessage == nil)
    }

    @Test("Rename: a taken name stays on the field")
    func rename() async {
        let (viewModel, _) = await loaded()
        viewModel.beginRename("t2")
        api.with { $0.failures["renameTemplate:t2:Typical"] = .code("name_taken", status: 409) }
        viewModel.renameText = "Typical"
        await viewModel.commitRename()
        #expect(viewModel.showsRename && viewModel.renameError != nil)
        viewModel.renameText = "Quiet month"
        await viewModel.commitRename()
        #expect(!viewModel.showsRename)
        #expect(viewModel.rows.map(\.name).contains("Quiet month"))
    }

    @Test("Loading, empty and error states")
    func states() async {
        api.with { $0.failures["templates"] = .network() }
        let (viewModel, _) = await loaded()
        #expect(viewModel.phase.errorMessage == APIError.network().message)
        api.with { $0.failures = [:]; $0.templates = [] }
        await viewModel.load()
        #expect(viewModel.isEmpty)
    }
}

/// Counts callbacks from a view model.
@MainActor
final class Counter {
    var count = 0
}
