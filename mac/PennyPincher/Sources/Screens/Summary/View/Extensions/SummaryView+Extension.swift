import SwiftUI

extension SummaryView {
    func load() async {
        await viewModel.load()
    }

    func retry() {
        Task { await viewModel.load() }
    }

    func monthChanged() {
        Task { await viewModel.monthChanged() }
    }

    func previousMonth() {
        viewModel.month.previous()
    }

    func nextMonth() {
        viewModel.month.next()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }

    func openIncome(_ sourceID: String) {
        Task { await viewModel.showIncome(sourceID) }
    }

    func closeIncome() {
        viewModel.closeIncome()
    }

    func highlight(_ id: String) {
        viewModel.toggleHighlight(id)
    }

    func addIncome() {
        viewModel.addIncome()
    }

    func addExpenses() {
        viewModel.addExpenses()
    }

    func review() {
        viewModel.reviewUnconfirmed()
    }

    func undoApply() {
        Task { await viewModel.templates.undo() }
    }

    func confirmAll() {
        Task { await viewModel.confirmAll() }
    }

    func selectTemplate(_ id: String) {
        Task { await viewModel.templates.select(id) }
    }

    func copyTemplate() {
        let id = viewModel.templates.selectedTemplateID
        Task { await viewModel.templates.apply(id) }
    }

    func startBlank() {
        viewModel.templates.startBlank()
    }

    func chooseApplyMode(_ request: ApplyChoiceRequest, _ mode: ApplyMode) {
        Task { await viewModel.templates.apply(request, mode: mode) }
    }

    var applyDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingApply != nil },
                set: { if !$0 { viewModel.templates.cancelApply() } })
    }

    func confirmUndo(_ request: UndoApplyRequest) {
        Task { await viewModel.templates.undo(request.applyID) }
    }

    var undoDialogPresented: Binding<Bool> {
        Binding(get: { viewModel.templates.pendingUndo != nil },
                set: { if !$0 { viewModel.templates.cancelUndo() } })
    }

    func openWelcomeStep(_ kind: WelcomeStep.Kind) {
        viewModel.openWelcomeStep(kind)
    }

    func hideWelcome() {
        viewModel.hideWelcome()
    }
}
