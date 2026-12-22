import Foundation

/// Where keyboard focus is on Add entries.
enum EntryFocus: Hashable {
    case merchant(UUID)
    case amount(UUID)
    case note(UUID)
    case incomeGross
}

/// What File ▸ New … starts on Add entries.
enum NewEntryKind {
    case expense
    case income
    case refund
}
