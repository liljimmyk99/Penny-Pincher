/// A choice in Settings › Preferences' currency symbol picker: the symbol and its name.
struct CurrencySymbolOption: Identifiable, Hashable {
    var symbol: String
    var title: String

    var id: String { symbol }
}
