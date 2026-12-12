import SwiftUI

/// The dry run: how many entries change, merchants that would be created, problems, and the first entries before and after.
struct BulkEditPreviewList: View {
    let draft: BulkEditDraft
    let preview: BulkEditResult?
    let lines: [BulkEditPreviewLine]
    let error: String?
    let isPreviewing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let error {
                Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(Color.unconfirmed)
            } else if isPreviewing {
                ProgressView().controlSize(.small)
            } else if let preview {
                Text("search.preview.summary \(preview.changed) \(preview.unchanged)").font(.callout.weight(.semibold))
                if !preview.createdMerchants.isEmpty {
                    Text("search.preview.newMerchants \(preview.createdMerchants.joined(separator: ", "))")
                        .font(.caption).foregroundStyle(Color.unconfirmed)
                }
                ForEach(preview.problems.prefix(5)) { problem in
                    Label(problem.message, systemImage: "exclamationmark.triangle")
                        .font(.caption).foregroundStyle(Color.unconfirmed)
                }
                if preview.problems.count > 5 {
                    Text("search.preview.moreProblems \(preview.problems.count - 5)").font(.caption).foregroundStyle(.secondary)
                }
                ForEach(lines.prefix(4)) { line in
                    VStack(alignment: .leading, spacing: 0) {
                        Text(line.before).strikethrough().foregroundStyle(.secondary)
                        Text(line.after)
                    }
                    .font(.caption)
                    .accessibilityElement(children: .combine)
                }
            } else if !draft.canApply {
                Text("search.preview.empty").font(.caption).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }
}
