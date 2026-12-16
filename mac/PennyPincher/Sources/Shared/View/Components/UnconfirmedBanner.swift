import SwiftUI

/// Template copies still need a look: the count, Review, Undo and "Confirm all
/// as-is". With nothing unconfirmed, only Undo (a replaced month).
struct UnconfirmedBanner: View {
    let text: String
    var hasUnconfirmed = true
    let isWorking: Bool
    let isReviewing: Bool
    let canUndo: Bool
    let onReview: () -> Void
    let onUndo: () -> Void
    let onConfirmAll: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "circle.fill")
                .font(.caption2)
                .foregroundStyle(hasUnconfirmed ? Color.brand : .secondary)
                .accessibilityHidden(true)
            Text(text)
                .foregroundStyle(hasUnconfirmed ? Color.unconfirmed : .primary)
                .frame(maxWidth: .infinity, alignment: .leading)
            if hasUnconfirmed {
                Button(isReviewing ? "transactions.showAll" : "transactions.review", action: onReview)
            }
            if canUndo {
                Button("transactions.undo", action: onUndo)
                    .disabled(isWorking)
            }
            if hasUnconfirmed {
                Button("transactions.confirmAll", action: onConfirmAll)
                    .disabled(isWorking)
            }
        }
        .padding(10)
        .background(hasUnconfirmed ? Color.unconfirmedBackground : Color.secondary.opacity(0.12), in: .rect(cornerRadius: 8))
        .accessibilityElement(children: .contain)
    }
}
