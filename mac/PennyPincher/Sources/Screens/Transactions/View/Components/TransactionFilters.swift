import SwiftUI

/// "All categories" plus a chip per category with entries. The refund filter is in the toolbar.
struct TransactionFilters: View {
    let chips: [CategoryChip]
    let isAllSelected: Bool
    let onAll: () -> Void
    let onToggle: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("transactions.spendingByCategory")
                .font(.headline)
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    Button("transactions.filter.allCategories", action: onAll)
                        .buttonStyle(.bordered)
                        .tint(isAllSelected ? .brandPrimary : nil)
                        .accessibilityAddTraits(isAllSelected ? .isSelected : [])
                    ForEach(chips) { chip in
                        CategoryChipButton(chip: chip, onToggle: onToggle)
                    }
                }
                .padding(.bottom, 4)
            }
        }
    }
}
