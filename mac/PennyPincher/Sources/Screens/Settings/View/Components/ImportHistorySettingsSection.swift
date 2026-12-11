import SwiftUI

/// Settings › Data › Import history: date, file, entries, status and Undo batch.
struct ImportHistorySettingsSection: View {
    let history: [ImportSummary]
    let phase: LoadPhase
    let isBusy: Bool
    let onUndo: (ImportSummary) -> Void
    let onRetry: () -> Void

    var body: some View {
        Section("import.history.title") {
            if let message = phase.errorMessage {
                LoadFailedView(message: message, onRetry: onRetry)
            } else if phase == .loading {
                ProgressView("common.loading")
                    .frame(maxWidth: .infinity)
            } else if history.isEmpty {
                ContentUnavailableView("import.history.empty", systemImage: "clock.arrow.circlepath",
                                       description: Text("settings.data.history.empty"))
            } else {
                ForEach(history) { summary in
                    ImportHistoryRow(summary: summary, isBusy: isBusy, onUndo: { onUndo(summary) })
                }
            }
        }
    }
}
