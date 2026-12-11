import SwiftUI

/// Confirms a merge: which name to keep (a selected one or a new one) and how
/// many entries change. Nothing is lost, so Merge is the default button.
struct MergeMerchantsSheet: View {
    @Bindable var viewModel: MerchantsSettingsViewModel
    let onMerge: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(viewModel.mergeTitle)
                .font(.title3.weight(.semibold))
            Text(viewModel.mergeDetail)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Picker("merchants.merge.keep", selection: $viewModel.mergeChoice) {
                ForEach(viewModel.mergeOptions) { option in
                    Text(option.label).tag(MergeChoice.existing(option.id))
                }
                Text("merchants.merge.newName").tag(MergeChoice.newName)
            }
            .pickerStyle(.radioGroup)
            .onChange(of: viewModel.mergeChoice, viewModel.mergeEdited)
            TextField("merchants.merge.newName.placeholder", text: $viewModel.mergeNewName)
                .textFieldStyle(.roundedBorder)
                .disabled(viewModel.mergeChoice != .newName)
                .onChange(of: viewModel.mergeNewName, viewModel.mergeEdited)
            Label(viewModel.mergeSummary, systemImage: "info.circle")
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.brandPrimary.opacity(0.15), in: .rect(cornerRadius: 8))
            FieldError(message: viewModel.mergeError)
            SheetButtons(isSaving: viewModel.isWorking, canSave: viewModel.canConfirmMerge,
                         saveTitle: "merchants.merge.confirm", onSave: onMerge, onCancel: onCancel)
        }
        .padding(20)
        .frame(width: 460)
    }
}
