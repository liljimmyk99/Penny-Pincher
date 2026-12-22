import SwiftUI

extension TrendDetailPane {
    /// The month whose entries are listed; choosing none closes the list.
    var monthSelection: Binding<String?> {
        Binding(get: { viewModel.selectedMonth }, set: { month in
            if let month { onSelectMonth(month) } else { onClearMonth() }
        })
    }
}
