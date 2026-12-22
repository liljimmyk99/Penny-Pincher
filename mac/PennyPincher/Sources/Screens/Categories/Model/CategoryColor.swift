import Foundation

/// The colours a category can take: the chart palette (`ChartPalette`, the
/// web's `--chart-1…8`) as `#RRGGBB`, which the API's `Color` takes. Saving's
/// own blue is left out, so no category looks like Saving in a chart.
struct CategoryColor: Identifiable, Equatable, Sendable {
    var hex: String
    var name: LocalizedStringResource

    var id: String { hex }

    static let all: [CategoryColor] = [
        CategoryColor(hex: "#2DD4BF", name: "categories.color.teal"),
        CategoryColor(hex: "#FBBF24", name: "categories.color.amber"),
        CategoryColor(hex: "#C4B5FD", name: "categories.color.lavender"),
        CategoryColor(hex: "#FB7185", name: "categories.color.rose"),
        CategoryColor(hex: "#A3E635", name: "categories.color.lime"),
        CategoryColor(hex: "#38BDF8", name: "categories.color.sky"),
        CategoryColor(hex: "#E879F9", name: "categories.color.orchid"),
        CategoryColor(hex: "#94A3B8", name: "categories.color.slate"),
    ]

    /// A colour's name for labels: a palette name, "Automatic" for none, else the hex.
    /// - Parameter hex: The category's `#RRGGBB`, or nil for automatic.
    /// - Returns: The localized name.
    static func name(of hex: String?) -> String {
        guard let hex else { return String(localized: "categories.color.automatic") }
        if let match = all.first(where: { $0.hex.lowercased() == hex.lowercased() }) { return String(localized: match.name) }
        return hex.uppercased()
    }
}
