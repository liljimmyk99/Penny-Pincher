import SwiftUI

/// A row's status, flags and problem messages, all as text.
struct ImportRowStatusView: View {
    let row: ImportReviewRow

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Text(row.statusText)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(tint)
                ForEach(row.flagTexts, id: \.self) { flag in
                    Text(flag).font(.caption).foregroundStyle(.secondary)
                }
            }
            ForEach(Array(row.issues.enumerated()), id: \.offset) { _, issue in
                Text(issue.message).font(.caption2).foregroundStyle(Color.unconfirmed).lineLimit(2)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var tint: Color {
        switch row.status {
        case .ready: Color.income
        case .problem: Color.unconfirmed
        case .skipped: .secondary
        }
    }
}
