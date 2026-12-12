import SwiftUI

/// One kind of problem: what it is, how to fix it and where it is in the file.
struct ImportProblemGroupView: View {
    let group: ImportProblemGroup
    /// "Map to…" for unknown categories and income sources.
    var onMap: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(group.title).font(.headline)
                Text(verbatim: Formats.current.count(group.count))
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 6)
                    .background(Color.unconfirmedBackground, in: .capsule)
                    .foregroundStyle(Color.unconfirmed)
                if let onMap {
                    Spacer()
                    Button("import.problems.map", action: onMap)
                }
            }
            Text(group.hint).foregroundStyle(.secondary)
            Text(group.references)
                .font(.caption)
                .foregroundStyle(.secondary)
                .textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
