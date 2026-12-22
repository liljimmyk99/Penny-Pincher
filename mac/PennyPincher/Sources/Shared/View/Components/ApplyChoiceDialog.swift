import SwiftUI

/// Applying to a month with entries: add what's missing (default) or replace it all.
struct ApplyChoiceDialog: ViewModifier {
    let request: ApplyChoiceRequest?
    let isPresented: Binding<Bool>
    let onChoose: (ApplyChoiceRequest, ApplyMode) -> Void

    /// Adds the dialog. Return chooses Add missing items.
    /// - Parameter content: The view the dialog belongs to.
    /// - Returns: The view with the dialog attached.
    func body(content: Content) -> some View {
        content.confirmationDialog(request?.title ?? "", isPresented: isPresented,
                                   titleVisibility: .visible, presenting: request) { request in
            Button("month.apply.addMissing") { onChoose(request, .addMissing) }
                .keyboardShortcut(.defaultAction)
            Button("month.apply.replace", role: .destructive) { onChoose(request, .replaceMonth) }
            Button("common.cancel", role: .cancel) {}
        } message: { request in
            Text(request.message)
        }
    }
}
