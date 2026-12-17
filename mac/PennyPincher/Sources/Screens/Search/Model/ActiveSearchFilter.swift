import Foundation

/// One filter that narrows the search, shown as a removable chip.
struct ActiveSearchFilter: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    /// The search without this filter.
    let cleared: SearchFilter
}
