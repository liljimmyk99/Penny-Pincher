/// One template in Settings › Templates.
struct TemplateSettingsRow: Identifiable, Equatable {
    var id: String
    var name: String
    var isDefault: Bool
    var itemsText: String
    var editedText: String
}
