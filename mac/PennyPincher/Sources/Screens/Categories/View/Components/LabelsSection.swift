import SwiftUI

/// Settings › Categories & income: the spending labels, with add, rename and delete.
struct LabelsSection: View {
    @Bindable var viewModel: CategoriesViewModel

    var body: some View {
        Section {
            ForEach(viewModel.labels) { label in
                LabelRow(label: label, onRename: { viewModel.requestRenameLabel(label.id, to: $0) },
                         onDelete: { viewModel.pendingLabelDelete = label })
                    // A saved name replaces what was typed.
                    .id("\(label.id):\(label.name)")
            }
            AddItemField(placeholder: "labels.add.placeholder", buttonTitle: "labels.add.button",
                         text: $viewModel.newLabelName, error: viewModel.addLabelError,
                         isDisabled: viewModel.isSaving, onAdd: viewModel.requestAddLabel)
        } header: {
            Text("labels.title")
        } footer: {
            Text("labels.footer")
        }
        .confirmationDialog(
            Text("labels.delete.title \(viewModel.pendingLabelDelete?.name ?? "")"),
            isPresented: Binding(get: { viewModel.pendingLabelDelete != nil },
                                 set: { if !$0 { viewModel.pendingLabelDelete = nil } }),
            titleVisibility: .visible,
            presenting: viewModel.pendingLabelDelete
        ) { label in
            Button("labels.delete.confirm", role: .destructive) { viewModel.requestDeleteLabel(label.id) }
            Button("common.cancel", role: .cancel) {}
        } message: { label in
            Text("labels.delete.message \(label.expenseCount)")
        }
    }
}
