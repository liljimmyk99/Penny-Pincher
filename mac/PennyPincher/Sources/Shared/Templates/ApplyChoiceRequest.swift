/// The month has entries: the user picks what applying the template does with them.
struct ApplyChoiceRequest: Identifiable, Equatable, Sendable {
    var templateID: String
    var month: String
    var title: String
    var message: String
    var id: String { "\(month)/\(templateID)" }
}
