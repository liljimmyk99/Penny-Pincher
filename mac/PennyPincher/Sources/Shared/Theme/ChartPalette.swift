import SwiftUI

/// Chart colours for categories that have none of their own (matches the web
/// `--chart-1…8` tokens). Saving always keeps its own colour.
enum ChartPalette {
    /// The dark tokens: the app is always dark (#247).
    private static let palette: [String] = ["#2DD4BF", "#FBBF24", "#C4B5FD", "#FB7185", "#A3E635", "#38BDF8", "#E879F9", "#94A3B8"]

    /// A category's bar or slice colour: Saving is `Color.saving`, else its own
    /// `#RRGGBB`, else the palette slot for its id, so it
    /// is the same on every screen and month.
    /// - Parameters:
    ///   - isSaving: True for the Saving category.
    ///   - hex: The category's own `#RRGGBB`, or nil for automatic.
    ///   - id: The category's id, a number as text; anything else uses the first slot.
    /// - Returns: The colour to draw it in.
    static func color(isSaving: Bool, hex: String?, id: String) -> Color {
        if isSaving { return .saving }
        if let hex, let color = Color(hex: hex) { return color }
        return Color(hex: palette[(Int(id) ?? 0) % palette.count]) ?? .spent
    }
}

extension Color {
    /// `#RRGGBB` (the leading # is optional); nil for anything else.
    /// - Parameter hex: Six hexadecimal digits, with or without "#".
    init?(hex: String) {
        let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        guard digits.count == 6, let value = Int(digits, radix: 16) else { return nil }
        self.init(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255,
                  blue: Double(value & 0xFF) / 255)
    }
}
