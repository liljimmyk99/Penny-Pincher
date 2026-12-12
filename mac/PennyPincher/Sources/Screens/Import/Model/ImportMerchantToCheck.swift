/// A merchant spelling in the file that no stored merchant matches exactly.
struct ImportMerchantToCheck: Equatable, Identifiable {
    var spelling: String
    var rows: [ImportRowRef]
    /// The closest stored merchant, when there is one.
    var suggestion: String?

    var id: String { spelling.lowercased() }
    var count: Int { rows.count }
}
