import SwiftUI

/// The review's steps, newest first.
struct ImportHistorySteps: View {
    let history: ImportEditHistory

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("import.history.title").font(.headline)
            if history.items.isEmpty {
                Text("import.history.empty").foregroundStyle(.secondary)
            }
            ForEach(history.items) { step in
                HStack {
                    Text(title(step))
                    Spacer()
                    Text(step.createdAt, style: .time).foregroundStyle(.secondary)
                }
                .opacity(step.undone ? 0.5 : 1)
                .accessibilityElement(children: .combine)
            }
            if history.trimmed {
                Text("import.history.trimmed").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    /// A step in words: what was done, to how many rows, and whether it is undone.
    /// - Parameter step: The step.
    /// - Returns: The localized text.
    private func title(_ step: ImportEditStep) -> String {
        let action = switch step.action {
        case .edit: String(localized: "import.history.edit")
        case .skip: String(localized: "import.history.skip")
        case .restore: String(localized: "import.history.restore")
        case .revert: String(localized: "import.history.revert")
        }
        let undone = step.undone ? " " + String(localized: "import.history.undone") : ""
        return String(localized: "import.history.step \(action) \(step.rowsChanged)") + undone
    }
}
