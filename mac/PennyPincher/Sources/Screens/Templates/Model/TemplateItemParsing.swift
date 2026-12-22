/// Parsing shared by the template item editors.
enum TemplateItemParsing {
    /// A day of month, 1 to 31.
    /// - Parameter text: The day as typed.
    /// - Returns: The day, or nil when it isn't a whole number from 1 to 31.
    static func day(_ text: String) -> Int? {
        guard let value = Int(text.trimmed), (1...31).contains(value) else { return nil }
        return value
    }
}
