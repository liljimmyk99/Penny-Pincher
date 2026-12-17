import SwiftUI

/// Nothing in this month matches; a text filter can carry on in Search across every month.
struct NoMatchView: View {
    let message: LocalizedStringResource
    let searchText: String?
    let onSearchAll: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label(String(localized: message), systemImage: "list.bullet")
        } actions: {
            if let searchText {
                Button("transactions.empty.searchAll \(searchText)", action: onSearchAll)
            }
        }
    }
}
