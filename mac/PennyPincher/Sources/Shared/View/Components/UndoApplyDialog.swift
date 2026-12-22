import SwiftUI

/// Confirms an Undo that removes every copy and restores what was deleted.
struct UndoApplyDialog: ViewModifier {
    let request: UndoApplyRequest?
    let isPresented: Binding<Bool>
    let onConfirm: (UndoApplyRequest) -> Void

    /// Adds the dialog, with a destructive Undo button.
    /// - Parameter content: The view the dialog belongs to.
    /// - Returns: The view with the dialog attached.
    func body(content: Content) -> some View {
        content.confirmationDialog(request?.title ?? "", isPresented: isPresented,
                                   titleVisibility: .visible, presenting: request) { request in
            Button("month.undo.confirm", role: .destructive) { onConfirm(request) }
            Button("common.cancel", role: .cancel) {}
        } message: { request in
            Text(request.message)
        }
    }
}
