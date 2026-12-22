import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Month templates view model")
struct MonthTemplatesViewModelTests {
    let api = Fixture.ledger { $0.templates = [Fixture.template(), Fixture.template("empty", name: "Empty", days: [])
        .withoutItems()] }
    let month = MonthSelection(month: "2026-11")

    /// A loaded view model on the suite's API and month.
    /// - Returns: The view model.
    private func loaded() async -> MonthTemplatesViewModel {
        let viewModel = MonthTemplatesViewModel(api: api, month: month)
        await viewModel.load()
        return viewModel
    }

    @Test("The offer lists templates with items and previews the first, in day order, with totals")
    func offer() async {
        let viewModel = await loaded()
        #expect(viewModel.canOffer)
        #expect(viewModel.offerTemplates.map(\.id) == ["t1"])
        #expect(viewModel.selectedTemplateID == "t1")
        #expect(viewModel.previewRows.map(\.dayText) == ["1", "15", "31"])
        #expect(viewModel.previewRows.map(\.title) == ["Corner Store", "Job · Paycheck", "Corner Store"])
        let totals = viewModel.previewTotals
        #expect(totals?.netIncomeCents == 200_000)
        #expect(totals?.spendingCents == 20_000)
        #expect(totals?.leftOverCents == 180_000)
        #expect(viewModel.offerTitle == "Start November 2026 from your template?")
    }

    @Test("Start blank hides the offer until the month changes")
    func startBlank() async {
        let viewModel = await loaded()
        viewModel.startBlank()
        #expect(!viewModel.canOffer)
        await viewModel.monthChanged()
        #expect(viewModel.canOffer)
    }

    @Test("No offer when every template is empty")
    func noOffer() async {
        let api = Fixture.ledger { $0.templates = [Fixture.template(days: []).withoutItems()] }
        let viewModel = MonthTemplatesViewModel(api: api, month: month)
        await viewModel.load()
        #expect(!viewModel.canOffer)
    }

    @Test("Applying to an empty month copies unconfirmed entries and offers Undo")
    func apply() async throws {
        let viewModel = await loaded()
        var changed = 0
        viewModel.onChange = { changed += 1 }
        await viewModel.apply("t1")
        #expect(api.with { $0.applyRequests.map(\.mode) } == [.addMissing])
        let apply = try #require(viewModel.undoableApply)
        #expect(apply.createdCount == 3 && apply.unconfirmedCount == 3)
        #expect(viewModel.statusMessage == "November 2026: 3 added, 0 skipped as already there, 0 deleted.")
        #expect(changed == 1)
        // Days 29–31 land on the last day of a shorter month.
        #expect(api.with { $0.expenses.map(\.date).sorted() } == ["2026-11-01", "2026-11-30"])
    }

    @Test("A month with data asks how; replacing deletes it all and Undo restores it after confirming")
    func replace() async throws {
        api.with { $0.expenses = [Fixture.expense("old", "2026-11-04", 500), Fixture.expense("older", "2026-11-05", 700)]
            $0.income = [Fixture.income("pay", "2026-11-06")] }
        let viewModel = await loaded()
        await viewModel.apply("t1")
        let request = try #require(viewModel.pendingApply)
        #expect(request.title == "November 2026 already has entries")
        #expect(request.message.contains("deletes 3 entries"))
        #expect(api.with { $0.applyRequests.isEmpty }, "nothing is applied before the user chooses")

        viewModel.cancelApply() // the dialog clears it before the button's work runs
        await viewModel.apply(request, mode: .replaceMonth)
        #expect(api.with { $0.expenses.map(\.id).contains("old") } == false)
        #expect(viewModel.statusMessage == "November 2026: 3 added, 0 skipped as already there, 3 deleted.")

        try await api.confirmAll(month: "2026-11")
        await viewModel.refreshApplies()
        #expect(viewModel.offersRestore, "still offered with nothing unconfirmed")
        await viewModel.undo()
        let undo = try #require(viewModel.pendingUndo)
        #expect(!api.calls.contains("undoTemplateApply:apply1"))
        await viewModel.undo(undo.applyID)
        #expect(api.with { $0.expenses.map(\.id).sorted() } == ["old", "older"])
        #expect(viewModel.statusMessage == "Removed 3 entries and restored 3.")
        #expect(viewModel.undoableApply == nil)
    }

    @Test("Add missing items keeps what is there and reports the skipped ones")
    func addMissing() async throws {
        api.with { $0.income = [Fixture.income("pay", "2026-11-06")] }
        let viewModel = await loaded()
        await viewModel.apply("t1")
        let request = try #require(viewModel.pendingApply)
        await viewModel.apply(request, mode: .addMissing)
        #expect(api.with { $0.income.map(\.id) } == ["pay"])
        #expect(viewModel.statusMessage == "November 2026: 2 added, 1 skipped as already there, 0 deleted.")
        #expect(viewModel.offersRestore == false)
    }

    @Test("A month that can't be read is not taken for empty")
    func unknownMonth() async {
        api.with { $0.failures["incomeEntries:2026-11"] = APIError.network() }
        let viewModel = await loaded()
        await viewModel.apply("t1")
        #expect(api.with { $0.applyRequests.isEmpty })
        #expect(viewModel.pendingApply == nil && viewModel.errorMessage != nil)
    }

    @Test("A superseded Undo says to undo the newer apply first")
    func superseded() async {
        let viewModel = await loaded()
        await viewModel.apply("t1")
        api.with { $0.failures["undoTemplateApply:apply1"] = APIError.code("apply_superseded", status: 409) }
        await viewModel.undo()
        #expect(viewModel.errorMessage == "A later template was applied to this month. Undo that one first.")
    }

    @Test("Undo removes the unconfirmed copies and then hides itself")
    func undo() async {
        let viewModel = await loaded()
        await viewModel.apply("t1")
        await viewModel.undo()
        #expect(api.with { $0.expenses.isEmpty && $0.income.isEmpty })
        #expect(viewModel.undoableApply == nil)
        #expect(viewModel.statusMessage == "Removed 3 unconfirmed entries.")
    }

    @Test("Undo is hidden once everything is confirmed")
    func undoHiddenWhenConfirmed() async throws {
        let viewModel = await loaded()
        await viewModel.apply("t1")
        try await api.confirmAll(month: "2026-11")
        await viewModel.refreshApplies()
        #expect(viewModel.undoableApply == nil)
    }

    @Test("A failed apply shows the server's message")
    func failure() async {
        api.with { $0.failures["applyTemplate:2026-11:t1:add_missing"] = APIError.code("internal", status: 500) }
        let viewModel = await loaded()
        await viewModel.apply("t1")
        #expect(viewModel.errorMessage != nil)
        #expect(viewModel.pendingApply == nil)
    }
}

private extension Template {
    /// The same template with no expense or income items.
    /// - Returns: The copy.
    func withoutItems() -> Template {
        var copy = self
        copy.expenseItems = []
        copy.incomeItems = []
        return copy
    }
}
