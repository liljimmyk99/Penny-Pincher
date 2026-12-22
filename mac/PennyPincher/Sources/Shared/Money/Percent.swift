/// Whole percentages without floating point.
enum Percent {
    /// "34%", or "—" when there is no whole to compare with. Rounded half up.
    /// - Parameters:
    ///   - part: The part, in the same unit as `total` (integer cents).
    ///   - total: The whole.
    /// - Returns: The percentage, or "—" when `total` is zero or negative.
    static func share(_ part: Int, of total: Int) -> String {
        guard total > 0 else { return "—" }
        return "\((part * 200 + total) / (total * 2))%"
    }
}
