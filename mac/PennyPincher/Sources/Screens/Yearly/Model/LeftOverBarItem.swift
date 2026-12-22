/// One month's bar in Yearly's left-over chart. Only months with entries have one.
struct LeftOverBarItem: Identifiable, Equatable {
    /// `YYYY-MM`.
    var id: String
    /// "Jan".
    var label: String
    /// Left over in integer cents; negative when the month was overspent.
    var cents: Int
    /// "$500.00", or "$200.00 over".
    var text: String
    var accessibilityLabel: String
}
