import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Menu bar quick add")
struct QuickAddViewModelTests {
    static let cafe = Merchant(id: Fixture.cafe.id, name: Fixture.cafe.name, entryCount: 1,
                               topCategoryID: Fixture.fun.id)

    let api = Fixture.ledger { state in
        state.merchants = [Fixture.store, Self.cafe]
        state.expenses = [Fixture.expense("old", "2026-09-30", 4_000, category: Fixture.fun.id, merchant: Fixture.cafe)]
    }

    /// Counts saves the main window was told about.
    final class SaveLog {
        var count = 0
    }

    /// A quick add form on 14 October 2026 that searches merchants without waiting. Nothing is
    /// loaded yet.
    /// - Parameters:
    ///   - signedIn: Whether someone is signed in.
    ///   - account: The signed-in account's id.
    ///   - saves: Counts the saved expenses.
    ///   - savedDuration: How long "Saved" shows.
    /// - Returns: The form.
    private func make(signedIn: Bool = true, account: String = "u1", saves: SaveLog = SaveLog(),
                      savedDuration: Duration = .seconds(60)) -> QuickAddViewModel {
        let api = api
        return QuickAddViewModel(
            target: { signedIn ? QuickAddTarget(accountID: account, api: api, onSaved: { saves.count += 1 }) : nil },
            today: { "2026-10-14" }, searchDelay: .zero, savedDuration: savedDuration
        )
    }

    /// A signed-in form that has been opened, with its categories loaded.
    /// - Parameters:
    ///   - saves: Counts the saved expenses.
    ///   - savedDuration: How long "Saved" shows.
    /// - Returns: The form.
    private func loaded(saves: SaveLog = SaveLog(), savedDuration: Duration = .seconds(60)) async -> QuickAddViewModel {
        let viewModel = make(saves: saves, savedDuration: savedDuration)
        await viewModel.appeared()
        return viewModel
    }

    @Test("Opens with today's date and the categories")
    func opens() async {
        let viewModel = await loaded()
        #expect(viewModel.isSignedIn)
        #expect(viewModel.phase == .loaded)
        #expect(viewModel.date == "2026-10-14")
        #expect(viewModel.categories == Fixture.categories)
        #expect(viewModel.focusRequest == 1)
    }

    @Test("Signed out, it shows a hint and calls nothing")
    func signedOut() async {
        let viewModel = make(signedIn: false)
        await viewModel.appeared()
        await viewModel.save()
        #expect(!viewModel.isSignedIn)
        #expect(api.calls.isEmpty)
    }

    @Test("Checks the fields before saving", arguments: [
        ("", "12.50", Fixture.food.id, ExpenseField.merchant, "Enter a merchant."),
        ("Cafe", "", Fixture.food.id, .amount, "Enter an amount."),
        ("Cafe", "12.345", Fixture.food.id, .amount, "Enter an amount like 12.34."),
        ("Cafe", "0", Fixture.food.id, .amount, "The amount can’t be zero."),
        ("Cafe", "12.50", "", .category, "Choose a category."),
    ])
    func validates(merchant: String, amount: String, category: String, field: ExpenseField, message: String) async {
        let viewModel = await loaded()
        viewModel.merchant = merchant
        viewModel.amount = amount
        if !category.isEmpty { viewModel.categoryID = category }
        await viewModel.save()
        #expect(viewModel.error(field) == message)
        #expect(!api.calls.contains("createExpenses"))
    }

    @Test("Saves one expense in integer cents on today's date, then resets and tells the main window")
    func saves() async throws {
        let saves = SaveLog()
        let viewModel = await loaded(saves: saves)
        viewModel.merchant = " Corner Store "
        viewModel.amount = "$1,234.56"
        viewModel.categoryID = Fixture.food.id
        viewModel.note = " Weekly shop "
        await viewModel.save()

        let drafts = try #require(api.with { $0.createdDrafts }.first)
        #expect(drafts == [ExpenseDraft(date: "2026-10-14", amountCents: 123_456, categoryID: Fixture.food.id,
                                        merchantName: "Corner Store", note: "Weekly shop", refundedExpenseID: nil)])
        #expect(viewModel.statusMessage == "Saved")
        #expect(viewModel.errorMessage == nil)
        #expect(viewModel.merchant.isEmpty && viewModel.amount.isEmpty && viewModel.note.isEmpty)
        #expect(viewModel.categoryID.isEmpty)
        #expect(viewModel.date == "2026-10-14")
        #expect(saves.count == 1)
        #expect(viewModel.focusRequest == 2)

        viewModel.amount = "5"
        #expect(viewModel.statusMessage == nil)
    }

    @Test("Saved shows briefly")
    func savedClears() async {
        let viewModel = await loaded(savedDuration: .zero)
        viewModel.merchant = "Cafe"
        viewModel.amount = "3"
        viewModel.categoryID = Fixture.food.id
        await viewModel.save()
        await settle()
        #expect(viewModel.statusMessage == nil)
        #expect(api.calls.contains("createExpenses"))
    }

    @Test("Offline: says nothing was saved and keeps the form")
    func offline() async {
        let saves = SaveLog()
        let viewModel = await loaded(saves: saves)
        api.with { $0.failures["createExpenses"] = .network() }
        viewModel.merchant = "Cafe"
        viewModel.amount = "4.20"
        viewModel.categoryID = Fixture.food.id
        await viewModel.save()
        #expect(viewModel.errorMessage == "Can’t reach the server, so nothing was saved. Check your connection and try again.")
        #expect(viewModel.statusMessage == nil)
        #expect(viewModel.merchant == "Cafe")
        #expect(viewModel.amount == "4.20")
        #expect(!viewModel.isSaving)
        #expect(saves.count == 0)
    }

    @Test("A refused field shows on that field")
    func refused() async {
        let viewModel = await loaded()
        api.with {
            $0.failures["createExpenses"] = APIError(code: "validation_failed", status: 400, message: "Invalid",
                                                     details: [.init(field: "items[0].category_id", issue: "Unknown category.")])
        }
        viewModel.merchant = "Cafe"
        viewModel.amount = "4"
        viewModel.categoryID = Fixture.food.id
        await viewModel.save()
        #expect(viewModel.error(.category) == "Unknown category.")
        #expect(viewModel.errorMessage == nil)
    }

    @Test("Offline when opened: an error with Retry")
    func loadFails() async {
        api.with { $0.failures["categories"] = .network() }
        let viewModel = make()
        await viewModel.appeared()
        #expect(viewModel.phase == .failed("Can’t reach the server. Quick add works when you’re online."))
        #expect(!viewModel.canSave)
        api.with { $0.failures["categories"] = nil }
        await viewModel.retry()
        #expect(viewModel.phase == .loaded)
    }

    @Test("A known merchant brings its usual category")
    func merchantCategory() async {
        let viewModel = await loaded()
        viewModel.merchant = "caf"
        await settle()
        #expect(viewModel.suggestions == [Self.cafe])
        viewModel.merchant = "Cafe"
        await settle()
        #expect(viewModel.categoryID == Fixture.fun.id)
    }

    @Test("Another account starts a fresh form")
    func accountChange() async {
        var account = "u1"
        let api = api
        let viewModel = QuickAddViewModel(
            target: { QuickAddTarget(accountID: account, api: api, onSaved: {}) },
            today: { "2026-10-14" }, searchDelay: .zero
        )
        await viewModel.appeared()
        viewModel.merchant = "Cafe"
        await viewModel.appeared()
        #expect(viewModel.merchant == "Cafe")
        account = "u2"
        await viewModel.appeared()
        #expect(viewModel.merchant.isEmpty)
    }
}
