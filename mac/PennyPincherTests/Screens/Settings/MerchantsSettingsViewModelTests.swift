import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings › Merchants")
struct MerchantsSettingsViewModelTests {
    let api = Fixture.ledger { state in
        state.merchantSummaries = [
            MerchantSummary(id: "m-store", name: "Corner Store", entryCount: 12),
            MerchantSummary(id: "m-store2", name: "corner str", entryCount: 3),
            MerchantSummary(id: "m-cafe", name: "Cafe", entryCount: 1),
        ]
    }

    /// A loaded view model on the suite's API. Later searches don't wait.
    /// - Returns: The view model.
    private func loaded() async -> MerchantsSettingsViewModel {
        let viewModel = MerchantsSettingsViewModel(api: api, accountID: "u1", debounce: .zero)
        await viewModel.searchChanged()
        return viewModel
    }

    @Test("Loads every merchant with its entry count, then searches what was typed")
    func search() async {
        let viewModel = await loaded()
        #expect(viewModel.phase == .loaded)
        #expect(viewModel.merchants.map(\.name) == ["Cafe", "corner str", "Corner Store"])
        #expect(MerchantsSettingsViewModel.entriesText(1) == "1 entry")
        #expect(MerchantsSettingsViewModel.entriesText(12) == "12 entries")

        viewModel.search = " corner "
        await viewModel.searchChanged()
        #expect(api.with { $0.merchantSearches } == ["", "corner"])
        #expect(viewModel.merchants.count == 2)

        // The same search again sends nothing.
        await viewModel.searchChanged()
        #expect(api.with { $0.merchantSearches }.count == 2)

        viewModel.search = "zzz"
        await viewModel.searchChanged()
        #expect(viewModel.noMatches && !viewModel.isEmpty)
    }

    @Test("No merchants at all is the empty state; a failure is the error state")
    func emptyAndFailed() async {
        api.with { $0.merchantSummaries = [] }
        let viewModel = await loaded()
        #expect(viewModel.isEmpty)

        api.with { $0.failures["merchantList:"] = .network() }
        await viewModel.load()
        #expect(viewModel.phase.errorMessage?.hasPrefix("Couldn’t load merchants.") == true)
    }

    @Test("Fewest entries come first; a heading reverses or sorts by name; the same count is by name")
    func sort() async {
        api.with { $0.merchantSummaries.append(MerchantSummary(id: "m-bar", name: "bar", entryCount: 3)) }
        let viewModel = await loaded()
        #expect(viewModel.merchants.map(\.name) == ["Cafe", "bar", "corner str", "Corner Store"])
        viewModel.sortOrder = [KeyPathComparator(\.entryCount, order: .reverse)]
        #expect(viewModel.merchants.map(\.name) == ["Corner Store", "bar", "corner str", "Cafe"])
        viewModel.sortOrder = [KeyPathComparator(\.name, comparator: .localizedStandard)]
        #expect(viewModel.merchants.map(\.name) == ["bar", "Cafe", "Corner Store", "corner str"])
    }

    @Test("Renaming to another merchant's name says to merge instead; the sheet stays open after saving")
    func rename() async {
        let viewModel = await loaded()
        viewModel.beginEdit("m-cafe")
        #expect(viewModel.showsEdit && viewModel.renameText == "Cafe")

        viewModel.renameText = "  "
        await viewModel.commitRename()
        #expect(viewModel.renameError == "Enter a name.")

        viewModel.renameText = "CORNER STORE"
        await viewModel.commitRename()
        #expect(viewModel.renameError == "Another merchant already has this name. Select both and merge them instead.")

        viewModel.renameEdited()
        viewModel.renameText = "Coffee Bar"
        await viewModel.commitRename()
        #expect(viewModel.renameError == nil && viewModel.editTitle == "Edit “Coffee Bar”")
        #expect(api.calls.contains("renameMerchant:m-cafe:Coffee Bar"))
        #expect(viewModel.merchants.contains { $0.name == "Coffee Bar" })
        #expect(viewModel.statusMessage == "Renamed to “Coffee Bar”.")

        viewModel.endEdit()
        #expect(!viewModel.showsEdit && viewModel.entries == nil)
    }

    @Test("Editing a merchant lists its transactions; changing one reloads the counts and the other screens")
    func editEntries() async throws {
        let cafe = Merchant(id: "m-cafe", name: "Cafe")
        api.with { $0.expenses = [Fixture.expense("e1", "2026-03-04", 500, merchant: cafe), Fixture.expense("e2", "2026-03-05", 700)] }
        let viewModel = await loaded()
        var changes = 0
        viewModel.onEntriesChanged = { changes += 1 }
        viewModel.beginEdit("m-cafe")
        let entries = try #require(viewModel.entries)
        await entries.load()
        #expect(entries.entries.map(\.entryID) == ["e1"])

        entries.edit(entry: entries.entries[0])
        entries.draft?.merchant = "Corner Store"
        await entries.refreshPreview()
        // The entry has moved away by the time the list reloads.
        api.with { state in
            state.expenses.removeAll { $0.id == "e1" }
            state.merchantSummaries[state.merchantSummaries.firstIndex { $0.id == "m-cafe" }!].entryCount = 0
        }
        await entries.applyEdit()
        #expect(changes == 1 && entries.hasSearched && !entries.hasResults)
        while viewModel.merchants.first?.entryCount != 0 { await Task.yield() }
        #expect(viewModel.merchants.first?.name == "Cafe")
    }

    @Test("Merging needs two; the confirmation counts the entries that change and keeps the most used by default")
    func merge() async throws {
        let viewModel = await loaded()
        viewModel.selection = ["m-store"]
        #expect(!viewModel.canMerge)
        viewModel.beginMerge()
        #expect(!viewModel.showsMerge)

        viewModel.selection = ["m-store", "m-store2", "m-cafe"]
        #expect(viewModel.mergeButtonTitle == "Merge 3")
        viewModel.beginMerge()
        #expect(viewModel.showsMerge)
        #expect(viewModel.mergeChoice == .existing("m-store"))
        #expect(viewModel.mergeChangeCount == 4)
        #expect(viewModel.mergeSummary == "4 entries will change to “Corner Store”.")
        #expect(viewModel.mergeTitle == "Merge 3 merchants")

        viewModel.mergeChoice = .existing("m-cafe")
        #expect(viewModel.mergeChangeCount == 15)

        viewModel.mergeChoice = .newName
        #expect(!viewModel.canConfirmMerge)
        viewModel.mergeNewName = " Corner Shop "
        #expect(viewModel.canConfirmMerge)
        await viewModel.confirmMerge()

        let merge = try #require(api.with { $0.merges.last })
        // The most used merchant's row is kept and renamed.
        #expect(merge.ids.first == "m-store")
        #expect(Set(merge.ids) == ["m-store", "m-store2", "m-cafe"])
        #expect(merge.name == "Corner Shop")
        #expect(!viewModel.showsMerge && viewModel.selection.isEmpty)
        #expect(viewModel.merchants.map(\.name) == ["Corner Shop"])
        #expect(viewModel.mergeUndo?.message == "Merged 3 merchants into “Corner Shop”. 4 entries changed.")
    }

    @Test("A suggested pair opens the merge sheet on the two, or is dismissed; changes reload the suggestions")
    func suggestions() async {
        let store = MerchantSummary(id: "m-store", name: "Corner Store", entryCount: 12)
        let store2 = MerchantSummary(id: "m-store2", name: "corner str", entryCount: 3)
        let pair = MerchantSuggestion(first: store, second: store2)
        api.with { $0.merchantSuggestions = [pair] }
        let viewModel = await loaded()
        #expect(viewModel.suggestions == [pair])

        // Typing a search doesn't ask again.
        viewModel.search = "cafe"
        await viewModel.searchChanged()
        #expect(api.calls.filter { $0 == "merchantSuggestions" }.count == 1)

        viewModel.selection = ["m-cafe"]
        viewModel.beginMerge(pair)
        #expect(viewModel.showsMerge && viewModel.selection == ["m-store", "m-store2"])
        #expect(viewModel.mergeChoice == .existing("m-store"))

        api.with { $0.merchantSuggestions = [] }
        await viewModel.confirmMerge()
        #expect(viewModel.suggestions.isEmpty)

        api.with { $0.merchantSuggestions = [pair] }
        await viewModel.load()
        api.with { $0.failures["dismissMerchantSuggestion"] = .network() }
        await viewModel.dismiss(pair)
        #expect(viewModel.suggestions == [pair] && viewModel.errorMessage != nil)

        api.with { $0.failures = [:] }
        await viewModel.dismiss(pair)
        #expect(api.with { $0.dismissals } == [["m-store", "m-store2"]])
        #expect(viewModel.suggestions.isEmpty && viewModel.errorMessage == nil)
    }

    @Test("A selection hidden by a new search still merges")
    func selectionAcrossSearches() async {
        let viewModel = await loaded()
        viewModel.selection = ["m-cafe"]
        viewModel.search = "corner"
        await viewModel.searchChanged()
        viewModel.selection.insert("m-store")
        #expect(viewModel.chosen.map(\.name) == ["Cafe", "Corner Store"])
        #expect(viewModel.canMerge)
    }

    @Test("A refused merge keeps the sheet open with the reason")
    func mergeRefused() async {
        let viewModel = await loaded()
        viewModel.selection = ["m-store", "m-cafe"]
        viewModel.beginMerge()
        api.with { $0.failures["mergeMerchants"] = .code("name_taken", status: 409) }
        await viewModel.confirmMerge()
        #expect(viewModel.showsMerge)
        #expect(viewModel.mergeError?.hasPrefix("Another merchant already has this name.") == true)
    }

    @Test("A merge offers Undo, which reloads")
    func undoMerge() async {
        let viewModel = await loaded()
        var changes = 0
        viewModel.onChange = { changes += 1 }
        viewModel.selection = ["m-store", "m-cafe"]
        viewModel.beginMerge()
        await viewModel.confirmMerge()
        #expect(viewModel.mergeUndo?.id == "u1" && viewModel.statusMessage == nil)

        await viewModel.undoMerge()
        #expect(api.calls.contains("undoMerchantMerge:u1"))
        #expect(viewModel.mergeUndo == nil && viewModel.errorMessage == nil)
        #expect(viewModel.statusMessage == "Merge undone. 4 entries moved back.")
        #expect(changes == 2)
    }

    @Test("A refused undo says why; only a fixable one keeps Undo", arguments: [
        ("restore_expired", false), ("not_found", false), ("not_latest_batch", true), ("name_taken", true),
    ])
    func undoRefused(code: String, keepsUndo: Bool) async {
        let viewModel = await loaded()
        viewModel.selection = ["m-store", "m-cafe"]
        viewModel.beginMerge()
        await viewModel.confirmMerge()
        api.with { $0.failures["undoMerchantMerge:u1"] = .code(code, status: code == "not_found" ? 404 : 409) }
        await viewModel.undoMerge()
        #expect(viewModel.errorMessage != nil)
        #expect((viewModel.mergeUndo != nil) == keepsUndo)
    }

    @Test("Delete is off, with a reason, for a merchant entries or template items use")
    func deleteBlocked() async {
        api.with { $0.merchantSummaries.append(MerchantSummary(id: "m-tpl", name: "Gym", entryCount: 0, templateItemCount: 1)) }
        let viewModel = await loaded()
        let store = viewModel.merchants.first { $0.id == "m-store" }!
        let gym = viewModel.merchants.first { $0.id == "m-tpl" }!
        #expect(!MerchantsSettingsViewModel.canDelete(store) && !MerchantsSettingsViewModel.canDelete(gym))
        #expect(MerchantsSettingsViewModel.deleteHelp(gym)?.contains("Merge or rename") == true)
        viewModel.requestDelete("m-tpl")
        #expect(!viewModel.showsDelete)
    }

    @Test("Deleting an unused merchant confirms first, names its saved trends, then reloads")
    func delete() async {
        api.with { $0.merchantSummaries.append(MerchantSummary(id: "m-old", name: "Old Shop", entryCount: 0, savedTrendCount: 2)) }
        let viewModel = await loaded()
        var changes = 0
        viewModel.onChange = { changes += 1 }
        #expect(MerchantsSettingsViewModel.deleteHelp(viewModel.merchants.first { $0.id == "m-old" }!) == nil)
        viewModel.selection = ["m-old"]
        viewModel.requestDelete("m-old")
        #expect(viewModel.showsDelete)
        #expect(viewModel.deleteTitle == "Delete “Old Shop”?")
        #expect(viewModel.deleteMessage.contains("2 saved trends"))

        viewModel.showsDelete = false
        #expect(!api.calls.contains("deleteMerchant:m-old"))

        viewModel.requestDelete("m-old")
        // The view passes the merchant along: the dialog clears `deleteTarget` as it closes.
        let target = viewModel.deleteTarget
        viewModel.showsDelete = false
        await viewModel.confirmDelete(target)
        #expect(api.calls.contains("deleteMerchant:m-old"))
        #expect(!viewModel.merchants.contains { $0.id == "m-old" })
        #expect(viewModel.selection.isEmpty)
        #expect(viewModel.statusMessage == "Deleted “Old Shop”.")
        #expect(changes == 1)
    }

    @Test("A merchant that came into use meanwhile says to merge or rename")
    func deleteInUse() async {
        api.with { $0.merchantSummaries.append(MerchantSummary(id: "m-old", name: "Old Shop", entryCount: 0)) }
        let viewModel = await loaded()
        viewModel.requestDelete("m-old")
        #expect(viewModel.deleteMessage == "No entries or template items use this merchant.")
        api.with { $0.merchantSummaries[$0.merchantSummaries.count - 1].entryCount = 1 }
        await viewModel.confirmDelete()
        #expect(viewModel.errorMessage?.contains("Merge or rename it instead.") == true)
        #expect(viewModel.merchants.contains { $0.id == "m-old" })
    }
}
