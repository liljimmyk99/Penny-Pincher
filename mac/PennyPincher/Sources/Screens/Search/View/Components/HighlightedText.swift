import SwiftUI

/// Text with every case-insensitive match of the search marked (background plus bold, never colour alone).
struct HighlightedText: View {
    let text: String
    let query: String

    var body: some View {
        Text(marked)
    }

    private var marked: AttributedString {
        var result = AttributedString(text)
        let needle = query.trimmingCharacters(in: .whitespaces)
        guard !needle.isEmpty else { return result }
        var searchStart = result.startIndex
        while searchStart < result.endIndex,
              let range = result[searchStart...].range(of: needle, options: .caseInsensitive) {
            result[range].backgroundColor = Color.brand.opacity(0.35)
            result[range].inlinePresentationIntent = .stronglyEmphasized
            searchStart = range.upperBound
        }
        return result
    }
}
