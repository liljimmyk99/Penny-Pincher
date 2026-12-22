import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Categories & sources view model")
struct CategoriesViewModelTests {
    let api = Fixture.ledger { state in
        state.categoryStats = [
            CategoryStats(categoryID: Fixture.food.id, entryCount: 12, totalCents: 34_500, yearTotalCents: 20_000),
        ]
        state.sourceStats = [
            IncomeSourceStats(incomeSourceID: Fixture.job.id, entryCount: 4, yearGrossCents: 400_000,
                              yearGrossTaxableCents: 2_000, yearNetCents: 1_532),
        ]
    }

    /// A loaded view model on the suite's API.
    /// - Returns: The view model.
    private func loaded() async -> CategoriesViewModel {
        let viewModel = CategoriesViewModel(api: api, today: "2026-10-14")
        await viewModel.load()
        return viewModel
    }

    @Test("Loads both lists with year-to-date money and all-time entries")
    func rows() async {
        let viewModel = await loaded()
        #expect(viewModel.phase == .loaded)
        #expect(api.calls.contains("categoryStats:2026"))
        #expect(viewModel.eyebrow.hasPrefix("2026"))

        let food = viewModel.categoryRows[1]
        #expect(food.columns == ["12", "$200.00"])
        #expect(viewModel.categoryRows[0].badges == [.saving])
        let other = viewModel.categoryRows[3]
        #expect(other.isLocked && !other.canDelete && other.badges == [.locked])
        #expect(!viewModel.categoryRows[0].canMoveUp && viewModel.categoryRows[2].canMoveUp)
        // "Other" moves like any category; only the "Other" income source keeps its place.
        #expect(viewModel.categoryRows[2].canMoveDown && other.canMoveUp && !other.canMoveDown && !other.isPinned)
        #expect(other.lockedHelp != nil)
        #expect(viewModel.categoryRows[0].swatch == .saving && other.swatch == .color(nil))
        #expect(viewModel.sourceRows[2].isPinned && viewModel.sourceRows[2].swatch == nil)

        let job = viewModel.sourceRows[0]
        #expect(job.columns == ["4", "$4,000.00", "$15.32", "23.4%"])
        #expect(!job.canDelete && job.deleteHelp != nil)
        #expect(viewModel.sourceRows[1].canDelete)
        #expect(viewModel.sourceRows[2].isLocked && !viewModel.sourceRows[2].canDelete)
    }

    @Test("A failed load shows the error")
    func loadFails() async {
        api.with { $0.failures["categories"] = .network() }
        let viewModel = await loaded()
        #expect(viewModel.phase.errorMessage == APIError.network().message)
    }

    @Test("Renames inline; Other can't be renamed; errors stay on the field")
    func rename() async {
        let viewModel = await loaded()
        viewModel.beginRename(.category, Fixture.other.id)
        #expect(viewModel.renaming == nil)

        viewModel.beginRename(.category, Fixture.food.id)
        #expect(viewModel.renameText == "Food")
        viewModel.renameText = "  "
        await viewModel.commitRename()
        #expect(viewModel.renameError == "Enter a name.")

        api.with { $0.failures["renameCategory:c-food:Fun"] = APIError(code: "name_taken", status: 409, message: "Taken") }
        viewModel.renameText = "Fun"
        await viewModel.commitRename()
        #expect(viewModel.renameError == "Taken")
        #expect(viewModel.isRenaming(.category, Fixture.food.id))

        viewModel.renameText = " Groceries "
        await viewModel.commitRename()
        #expect(viewModel.renaming == nil)
        #expect(viewModel.categories[1].name == "Groceries")
    }

    @Test("Deleting a category says how many expenses move to Other")
    func deleteCategory() async throws {
        let viewModel = await loaded()
        viewModel.requestDelete(.category, Fixture.other.id)
        #expect(viewModel.pendingDelete == nil)

        viewModel.requestDelete(.category, Fixture.food.id)
        let request = try #require(viewModel.pendingDelete)
        #expect(request.message == "12 expenses ($345.00) move to Other. Templates that use Food switch to Other too, and saved trends for it are removed.")
        #expect(request.confirmTitle == "Delete and move to Other")

        await viewModel.confirmDelete()
        #expect(api.calls.contains("deleteCategory:c-food"))
        #expect(viewModel.deletedMessage == "Category deleted. 12 entries moved to Other.")
        #expect(!viewModel.categories.contains(Fixture.food))

        await viewModel.undoDelete()
        #expect(api.calls.contains("restoreCategory:c-food"))
        #expect(viewModel.categories.contains(Fixture.food))
        #expect(viewModel.deletedMessage == nil && viewModel.errorMessage == nil)
        #expect(viewModel.statusMessage?.contains("Food") == true)
    }

    @Test("A refused restore says why; only a fixable one keeps Undo", arguments: [
        ("restore_expired", false), ("name_taken", true), ("not_found", false),
    ])
    func restoreRefused(code: String, keepsUndo: Bool) async {
        let viewModel = await loaded()
        viewModel.requestDelete(.category, Fixture.food.id)
        await viewModel.confirmDelete()
        api.with { $0.failures["restoreCategory:c-food"] = APIError(code: code, status: 409, message: "No") }
        await viewModel.undoDelete()
        #expect(viewModel.errorMessage?.contains("Food") == true)
        #expect((viewModel.deletedMessage != nil) == keepsUndo)
    }

    @Test("Only a source with no entries can be deleted")
    func deleteSource() async {
        let viewModel = await loaded()
        viewModel.requestDelete(.source, Fixture.job.id)
        #expect(viewModel.pendingDelete == nil)
        viewModel.requestDelete(.source, Fixture.otherSource.id)
        #expect(viewModel.pendingDelete == nil)
        viewModel.requestDelete(.source, Fixture.gig.id)
        #expect(viewModel.pendingDelete?.confirmTitle == "Delete source")
        await viewModel.confirmDelete()
        #expect(api.calls.contains("deleteIncomeSource:s-gig"))
    }

    @Test("Reordering moves \"Other\" too and saves the whole order")
    func reorder() async {
        let viewModel = await loaded()
        // Drag Saving below Other: Other is a category like the rest, so Saving lands last.
        await viewModel.move(.category, from: IndexSet(integer: 0), to: 4)
        #expect(api.with { $0.reorders.last } == ["c-food", "c-fun", "c-other", "c-saving"])

        await viewModel.move(.category, "c-other", by: -2)
        #expect(viewModel.categories.map(\.id) == ["c-other", "c-food", "c-fun", "c-saving"])

        // Moving past the ends does nothing.
        let calls = api.calls.count
        await viewModel.move(.category, "c-other", by: -1)
        #expect(api.calls.count == calls)
    }

    @Test("The \"Other\" income source keeps its place")
    func otherSourcePinned() async {
        let viewModel = await loaded()
        await viewModel.move(.source, Fixture.otherSource.id, by: -1)
        #expect(api.with { $0.reorders }.isEmpty)
        await viewModel.move(.source, from: IndexSet(integer: 2), to: 0)
        #expect(api.with { $0.reorders }.isEmpty)
    }

    @Test("\"Other\" can be recoloured; Saving keeps its own colour; a refusal puts the colour back")
    func recolor() async {
        let viewModel = await loaded()
        viewModel.openColorPicker(Fixture.other.id)
        #expect(viewModel.colorPickerFor == Fixture.other.id)
        await viewModel.recolor(Fixture.other.id, to: "#2DD4BF")
        #expect(viewModel.colorPickerFor == nil)
        #expect(api.calls.contains("recolorCategory:c-other"))
        #expect(viewModel.categories.last?.color == "#2DD4BF")
        #expect(viewModel.colorLabel(Fixture.other.id) == "Colour for Other: Teal")

        // Picking the colour it already has sends nothing.
        let calls = api.calls.count
        await viewModel.recolor(Fixture.other.id, to: "#2dd4bf")
        #expect(api.calls.count == calls)

        viewModel.openColorPicker(Fixture.saving.id)
        #expect(viewModel.colorPickerFor == nil)
        await viewModel.recolor(Fixture.saving.id, to: "#FBBF24")
        #expect(!api.calls.contains("recolorCategory:c-saving"))

        // Automatic clears it; a failure puts the old colour back.
        api.with { $0.failures["recolorCategory:c-food"] = .network() }
        await viewModel.recolor(Fixture.food.id, to: "#FB7185")
        #expect(viewModel.categories[1].color == nil)
        #expect(viewModel.errorMessage?.hasPrefix("Couldn’t save the colour.") == true)
        await viewModel.recolor(Fixture.other.id, to: nil)
        #expect(api.with { $0.recolors.last?.color } == .some(nil))
    }

    @Test("\"Other\" can't be renamed or deleted")
    func otherLocked() async {
        let viewModel = await loaded()
        viewModel.beginRename(.category, Fixture.other.id)
        #expect(viewModel.renaming == nil)
        viewModel.requestDelete(.category, Fixture.other.id)
        #expect(viewModel.pendingDelete == nil)
        let other = viewModel.categoryRows[3]
        #expect(other.isLocked && !other.canDelete)
    }

    @Test("A failed reorder puts the old order back")
    func reorderFails() async {
        let viewModel = await loaded()
        api.with { $0.failures["reorderIncomeSources"] = .network() }
        await viewModel.move(.source, Fixture.job.id, by: 1)
        #expect(viewModel.sources.map(\.id) == ["s-job", "s-gig", "s-other"])
        #expect(viewModel.errorMessage == APIError.network().message)
    }

    @Test("Adds a category and a source")
    func add() async {
        let viewModel = await loaded()
        await viewModel.addCategory()
        #expect(viewModel.addCategoryError == "Enter a name.")
        viewModel.newCategoryName = " Pets "
        await viewModel.addCategory()
        #expect(api.calls.contains("createCategory:Pets"))
        #expect(viewModel.newCategoryName.isEmpty)

        viewModel.newSourceName = String(repeating: "x", count: 101)
        await viewModel.addSource()
        #expect(viewModel.addSourceError == "Keep it under 100 characters.")
    }

    @Test("Reorder helper", arguments: [
        (["a", "b", "c"], "a", 2, ["b", "c", "a", "o"] as [String]?),
        (["a", "b", "c"], "c", 0, ["c", "a", "b", "o"]),
        (["a", "b", "c"], "b", 1, nil),
        (["a", "b", "c"], "b", 3, nil),
    ])
    func reorderHelper(ids: [String], id: String, to: Int, expected: [String]?) {
        let items = ids.map { Reorder.Item(id: $0, locked: false) } + [Reorder.Item(id: "o", locked: true)]
        #expect(Reorder.move(items, id: id, toUnlockedIndex: to) == expected)
    }
}
