import SwiftUI

extension ImportView {
    /// The screen appeared: loads the import history.
    @Sendable func load() async {
        await viewModel.load()
    }

    /// Closing the message: clears the error and the confirmation.
    func dismissMessage() {
        viewModel.dismissMessage()
    }

    /// Download template: fetches the workbook and asks where to save it.
    func downloadTemplate() {
        Task { await viewModel.downloadTemplate() }
    }

    /// Choose file: opens the file picker.
    func chooseFile() {
        isChoosingFile = true
    }

    /// The file picker closed: uploads the chosen file. Cancelling does nothing.
    /// - Parameter result: The file, or why there is none.
    func filePicked(_ result: Result<URL, any Error>) {
        guard case .success(let url) = result else { return }
        Task { await viewModel.upload(url: url) }
    }

    /// Files were dropped: uploads the first one, unless an import is running or has just finished.
    /// - Parameters:
    ///   - urls: The dropped files.
    ///   - location: Unused.
    /// - Returns: True when a file was taken.
    func filesDropped(_ urls: [URL], _ location: CGPoint) -> Bool {
        guard viewModel.stage == .upload || viewModel.stage == .review, let url = urls.first else { return false }
        Task { await viewModel.upload(url: url) }
        return true
    }

    /// Choose a different file: discards the checked file.
    func chooseDifferent() {
        Task { await viewModel.chooseDifferentFile() }
    }

    /// Download file with problems marked: fetches the problem rows and asks where to save them.
    func downloadProblems() {
        Task { await viewModel.downloadReviewProblems() }
    }

    /// Start: imports the ready rows.
    func start() {
        Task { await viewModel.startImport() }
    }

    /// Cancel on a running import: asks for confirmation.
    func askCancel() {
        viewModel.isConfirmingCancel = true
    }

    /// Cancel import in the dialog: stops the import and removes what it added.
    func confirmCancel() {
        Task { await viewModel.cancelImport() }
    }

    /// Undo in the history: asks for confirmation.
    /// - Parameter summary: The import to undo.
    func askUndo(_ summary: ImportSummary) {
        viewModel.askUndo(summary)
    }

    /// Undo import in the dialog: undoes what it asked about. The import is read first, because the
    /// dialog clears it as it closes.
    func confirmUndo() {
        let candidate = viewModel.undoCandidate
        Task { await viewModel.undo(candidate) }
    }

    /// Open Yearly on a finished import: shows the Yearly screen.
    func openYearly() {
        viewModel.openYearly()
    }

    /// Download skipped rows on a finished import: fetches its problem rows and asks where to save
    /// them.
    func downloadSkipped() {
        Task { await viewModel.downloadSkippedRows() }
    }

    /// Import another file: goes back to the upload stage.
    func importAnother() {
        viewModel.importAnother()
    }
}
