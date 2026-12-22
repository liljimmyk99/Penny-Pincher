import SwiftUI

/// The review of a checked file: tiles, the existing-months warning, By year,
/// the problems, and the footer.
struct ImportReviewView: View {
    let viewModel: ImportViewModel
    let onChooseDifferent: () -> Void
    let onDownloadProblems: () -> Void
    let onUploadFixed: () -> Void
    let onStart: () -> Void

    /// Map to… on a problem group: selects its rows and opens the edit sheet.
    /// - Parameter code: The group's issue code.
    func map(_ code: String) { Task { await viewModel.reviewer?.mapProblem(code: code) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            ImportReviewHeader(fileName: viewModel.fileName, isBusy: viewModel.isBusy,
                               onChooseDifferent: onChooseDifferent)
            HStack(spacing: 10) {
                FigureTile(title: "import.tile.found", value: Formats.current.count(viewModel.rowsFound), detail: nil, tint: .primary)
                FigureTile(title: "import.tile.range", value: viewModel.dateRange, detail: nil, tint: .primary)
                FigureTile(title: "import.tile.ready", value: Formats.current.count(viewModel.rowsReady), detail: nil, tint: Color.income)
                FigureTile(title: "import.tile.problems", value: Formats.current.count(viewModel.rowsWithProblems), detail: nil,
                           tint: viewModel.rowsWithProblems > 0 ? Color.unconfirmed : .secondary)
            }
            if let warning = viewModel.existingMonthsWarning {
                Label(warning, systemImage: "exclamationmark.triangle")
                    .foregroundStyle(Color.unconfirmed)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.unconfirmedBackground, in: .rect(cornerRadius: 8))
            }
            Text("import.years.title").font(.headline)
            ImportYearsTable(years: viewModel.years)
            if let reviewer = viewModel.reviewer {
                ImportRowsSection(viewModel: reviewer, years: viewModel.years.map(\.year))
            }
            if !viewModel.problemGroups.isEmpty {
                Text("import.problems.title").font(.headline)
                ForEach(viewModel.problemGroups) { group in
                    ImportProblemGroupView(group: group, onMap: viewModel.canMap(group.code) ? { map(group.code) } : nil)
                }
                if viewModel.hasMoreProblemsThanListed {
                    Text("import.problems.truncated").font(.caption).foregroundStyle(.secondary)
                }
            }
            Divider()
            ImportReviewFooter(
                startTitle: viewModel.startTitle,
                canStart: viewModel.canStart,
                hasProblems: viewModel.rowsWithProblems > 0,
                isBusy: viewModel.isBusy,
                onDownloadProblems: onDownloadProblems,
                onUploadFixed: onUploadFixed,
                onStart: onStart
            )
        }
    }
}
