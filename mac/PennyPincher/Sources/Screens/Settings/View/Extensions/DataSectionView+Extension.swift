import SwiftUI

extension DataSectionView {
    func load() async {
        await viewModel.load()
    }

    func retry() {
        Task { await viewModel.load() }
    }

    func export() {
        Task { await viewModel.export() }
    }

    func downloadTemplate() {
        Task { await viewModel.downloadTemplate() }
    }

    /// The Import screen is in the main window: show it there.
    func openImport() {
        viewModel.showImport()
        openWindow(id: "main")
    }

    func askUndo(_ summary: ImportSummary) {
        viewModel.askUndo(summary)
    }

    func confirmUndo() {
        Task { await viewModel.undoImport() }
    }

    var undoPresented: Binding<Bool> {
        Binding(get: { viewModel.importer.undoCandidate != nil }, set: { if !$0 { viewModel.cancelUndo() } })
    }

    func requestDeleteAll() {
        viewModel.requestDeleteAll()
    }

    func confirmEdited() {
        viewModel.confirmEdited()
    }

    func deleteAll() {
        Task { await viewModel.deleteAll() }
    }

    func cancelDeleteAll() {
        viewModel.cancelDeleteAll()
    }

    func dismissMessages() {
        viewModel.dismissMessages()
    }
}
