import AppKit
import Testing
@testable import PennyPincher

/// The asset catalog matches the colour table in mac/AGENTS.md. The app is
/// dark only (#247), so each colour has one value, the same in any appearance.
@Suite("Brand colours")
struct BrandColorTests {
    static let expected: [BrandColor: String] = [
        .primary: "#2F6BE0",
        .brand: "#F97316",
        .income: "#5BD68A",
        .saving: "#3D78EA",
        .spent: "#8C9AB0",
        .spending: "#60A5FA",
        .refund: "#6EE7A0",
        .refundBackground: "#0F2A1C",
        .unconfirmed: "#FDBA74",
        .unconfirmedBackground: "#2B1D12",
    ]

    @Test("The table covers every colour")
    func coversEveryColour() {
        #expect(Set(Self.expected.keys) == Set(BrandColor.allCases))
    }

    @Test("Each colour has its dark value, whatever the appearance", arguments: BrandColor.allCases)
    func darkOnly(color: BrandColor) throws {
        let named = try #require(NSColor(named: color.rawValue, bundle: Bundle(for: AppContainer.self)))
        #expect(hex(named, in: .darkAqua) == Self.expected[color])
        #expect(hex(named, in: .aqua) == Self.expected[color])
    }

    /// The sRGB value a colour has in an appearance.
    /// - Parameters:
    ///   - color: The colour.
    ///   - appearance: Light or dark.
    /// - Returns: `#RRGGBB`, or nil when it has no sRGB value.
    private func hex(_ color: NSColor, in appearance: NSAppearance.Name) -> String? {
        var result: String?
        NSAppearance(named: appearance)?.performAsCurrentDrawingAppearance {
            guard let rgb = color.usingColorSpace(.sRGB) else { return }
            let channels = [rgb.redComponent, rgb.greenComponent, rgb.blueComponent]
            result = "#" + channels.map { String(format: "%02X", Int(($0 * 255).rounded())) }.joined()
        }
        return result
    }
}
