/// A category's colour swatch: Saving always draws in its own colour; every
/// other category (Other included) takes a palette colour or none (automatic).
enum RowSwatch: Equatable, Sendable {
    case saving
    case color(String?)
}
