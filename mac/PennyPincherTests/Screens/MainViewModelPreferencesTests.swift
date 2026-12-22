import Foundation
import Testing
@testable import PennyPincher

/// The main window's side of Settings › Preferences (#260): saving the month on
/// screen as `last_viewed_month`, and the formats the detail area redraws on.
@MainActor
@Suite("Main window preferences")
struct MainViewModelPreferencesTests {
    /// A signed-in main window that saves the last viewed month without waiting.
    /// - Parameter change: Sets up the API's data.
    /// - Returns: The view model and its API.
    private func make(_ change: (inout FakeLedgerAPI.State) -> Void = { _ in }) async -> (MainViewModel, FakeLedgerAPI) {
        let (session, _) = await makeSession()
        let api = FakeLedgerAPI()
        api.with(change)
        let viewModel = MainViewModel(session: session, api: api, adminURL: URL(string: "https://spend.example.test/admin")!,
                                      defaults: makeTestDefaults(), recordDelay: .zero, openURL: { _ in })
        return (viewModel, api)
    }

    @Test("Saves the month a month screen shows, after Summary has read the landing month")
    func recordsMonth() async throws {
        let (viewModel, api) = await make { $0.preferences.lastViewedMonth = "2000-01" }
        let workspace = try #require(viewModel.workspace)
        let current = workspace.month.month
        #expect(viewModel.viewedMonth == current)

        // Summary hasn't read the landing month yet, so nothing is saved.
        await viewModel.recordViewedMonth()
        #expect(api.with { $0.preferenceUpdates }.isEmpty)

        await workspace.summary.load()
        await viewModel.recordViewedMonth()
        #expect(api.with { $0.preferenceUpdates } == [PreferencesUpdate(lastViewedMonth: .some(current))])

        // The same month again sends nothing.
        await viewModel.recordViewedMonth()
        #expect(api.with { $0.preferenceUpdates }.count == 1)

        workspace.month.previous()
        viewModel.selection = .transactions
        await viewModel.recordViewedMonth()
        #expect(api.with { $0.preferenceUpdates }.last == PreferencesUpdate(lastViewedMonth: .some(workspace.month.month)))
    }

    @Test("Screens without a month save nothing")
    func otherScreens() async throws {
        let (viewModel, api) = await make()
        viewModel.selection = .trends
        #expect(viewModel.viewedMonth == nil)
        await viewModel.recordViewedMonth()
        #expect(api.with { $0.preferenceUpdates }.isEmpty)
    }

    @Test("Formats come from the account's preferences")
    func formats() async throws {
        let (viewModel, _) = await make()
        #expect(viewModel.formats == .defaults)
    }
}
