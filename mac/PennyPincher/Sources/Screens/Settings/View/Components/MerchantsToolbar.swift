import SwiftUI

/// What the section is for, how many are selected, Rename and Merge.
struct MerchantsToolbar: View {
    let selectedText: String?
    let mergeTitle: String
    let canMerge: Bool
    let canRename: Bool
    let onRename: () -> Void
    let onMerge: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Text("merchants.intro")
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let selectedText {
                Text(selectedText)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
            }
            Button("merchants.menu.rename", systemImage: "pencil", action: onRename)
                .disabled(!canRename)
            Button(mergeTitle, systemImage: "arrow.triangle.merge", action: onMerge)
                .buttonStyle(.borderedProminent)
                .disabled(!canMerge)
        }
    }
}
