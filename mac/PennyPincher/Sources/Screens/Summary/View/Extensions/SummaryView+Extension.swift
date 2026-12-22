import SwiftUI

extension SummaryView {
    /// The screen appeared: loads the month.
    func load() async {
        await viewModel.load()
    }

    /// Retry on the failed state: loads the month again.
    func retry() {
        Task { await viewModel.load() }
    }

    /// The month changed: loads the new one.
    func monthChanged() {
        Task { await viewModel.monthChanged() }
    }

    /// The month switcher's back button: shows the month before.
    func previousMonth() {
        viewModel.month.previous()
    }

    /// The month switcher's forward button: shows the month after.
    func nextMonth() {
        viewModel.month.next()
    }

    /// Closing the message: clears errors and confirmations.
    func dismissMessages() {
        viewModel.dismissMessages()
    }

    /// Click on an income source: opens its entries.
    /// - Parameter sourceID: The source.
    func openIncome(_ sourceID: String) {
        Task { await viewModel.showIncome(sourceID) }
    }

    /// Done in the income sheet: closes it.
    func closeIncome() {
        viewModel.closeIncome()
    }

    /// Click on a category: highlights it, or stops.
    /// - Parameter id: The category.
    func highlight(_ id: String) {
        viewModel.toggleHighlight(id)
    }

    /// Add income: opens Add entries.
    func addIncome() {
        viewModel.addIncome()
    }

    /// Add expenses: opens Add entries.
    func addExpenses() {
        viewModel.addExpenses()
    }

    /// Review on the banner: opens Transactions on the unconfirmed entries.
    func review() {
        viewModel.reviewUnconfirmed()
    }

    /// Undo on the banner: undoes the month's latest template apply.
    func undoApply() {
        Task { await viewModel.templates.undo() }
    }

    /// Confirm all as-is: confirms every entry in the month.
    func confirmAll() {
        Task { await viewModel.confirmAll() }
    }

    /// A template was picked in the new-month offer: loads it.
    /// - Parameter id: The template.
    func selectTemplate(_ id: String) {
        Task { await viewModel.templates.select(id) }
    }

    /// Copy template in the new-month offer: applies the picked template to the month.
    func copyTemplate() {
        let id = viewModel.templates.selectedTemplateID
        Task { await viewModel.templates.apply(id) }
    }

    /// Start blank: hides the new-month offer.
    func startBlank() {
        viewModel.templates.startBlank()
    }

    /// A choice in the apply dialog: applies the template that way.
    /// - Parameters:
    ///   - request: What the dialog asked about.
    ///   - mode: Add missing items or replace the month.
    func chooseApplyMode(_ request: ApplyChoiceRequest, _ mode: ApplyMode) {
        Task { await viewModel.templates.apply(request, mode: mode) }
    }

    var applyDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingApply != nil },
                set: { if !$0 { viewModel.templates.cancelApply() } })
    }

    /// Undo in the dialog: undoes the apply it asked about.
    /// - Parameter request: What the dialog showed.
    func confirmUndo(_ request: UndoApplyRequest) {
        Task { await viewModel.templates.undo(request.applyID) }
    }

    var undoDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingUndo != nil },
                set: { if !$0 { viewModel.templates.cancelUndo() } })
    }

    /// A step in the welcome checklist: opens its screen.
    /// - Parameter kind: The step.
    func openWelcomeStep(_ kind: WelcomeStep.Kind) {
        viewModel.openWelcomeStep(kind)
    }

    /// Hide on the welcome checklist: hides it for good.
    func hideWelcome() {
        viewModel.hideWelcome()
    }
}
