/// Tax rate is derived, never stored (root AGENTS.md §5):
/// (gross taxable − net) ÷ gross taxable, and nothing when gross taxable is 0.
enum TaxRate {
    /// Tenths of a percent, rounded half up, so no `Double` touches the cents:
    /// 2000 taxable and 1532 net → 234 (23.4%).
    /// - Parameters:
    ///   - grossTaxableCents: Gross taxable income in integer cents.
    ///   - netCents: Net income in integer cents.
    /// - Returns: The rate in tenths of a percent, negative when net is above taxable, or nil when
    ///   gross taxable is zero or negative.
    static func permille(grossTaxableCents: Int, netCents: Int) -> Int? {
        guard grossTaxableCents > 0 else { return nil }
        let tax = grossTaxableCents - netCents
        let scaled = tax * 1000
        let rounded = (scaled * 2 + (scaled >= 0 ? grossTaxableCents : -grossTaxableCents)) / (2 * grossTaxableCents)
        return rounded
    }

    /// `"23.4%"` (or `"23,4%"` with a decimal comma), or `"—"` when there is no rate to show.
    /// - Parameters:
    ///   - grossTaxableCents: Gross taxable income in integer cents.
    ///   - netCents: Net income in integer cents.
    ///   - formats: The number format, for the decimal separator.
    /// - Returns: The rate with one decimal, or "—".
    static func format(grossTaxableCents: Int, netCents: Int, formats: Formats = .current) -> String {
        guard let value = permille(grossTaxableCents: grossTaxableCents, netCents: netCents) else { return "—" }
        return formats.percent(tenths: value)
    }
}
