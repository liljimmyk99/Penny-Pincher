import SwiftUI

struct UnconfirmedPill: View {
    @Environment(\.showsUnconfirmed) private var showsUnconfirmed

    var body: some View {
        if showsUnconfirmed {
            Pill(text: Text("transactions.unconfirmed"), foreground: .unconfirmed, background: .unconfirmedBackground)
        }
    }
}
