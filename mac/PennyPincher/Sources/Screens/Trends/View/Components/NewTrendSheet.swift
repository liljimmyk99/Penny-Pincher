import SwiftUI

/// New Trend: name, match by merchant / category / note text (a merchant or
/// note trend narrowed to a category or split by category), the time range and
/// the measure. The same sheet edits a saved trend.
struct NewTrendSheet: View {
    @Bindable var viewModel: NewTrendViewModel
    let onSave: () -> Void
    let onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(viewModel.isEditing ? "trends.edit.title" : "trends.new.title")
                .font(.title3.weight(.semibold))
            Text("trends.new.description")
                .font(.callout)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Form {
                TextField("trends.new.name", text: $viewModel.name)
                FieldError(message: viewModel.error(.name))
                Picker("trends.new.matchBy", selection: $viewModel.matchType) {
                    ForEach(SavedTrend.MatchType.allCases) { type in
                        Text(type.title).tag(type)
                    }
                }
                NewTrendValueField(viewModel: viewModel)
                FieldError(message: viewModel.error(.value))
                if viewModel.showsCategoryOptions {
                    NewTrendCategoryOptions(viewModel: viewModel)
                }
                NewTrendRangeField(viewModel: viewModel)
                Picker("trends.measure", selection: $viewModel.measure) {
                    ForEach(TrendMeasure.allCases) { measure in
                        Text(measure.title).tag(measure)
                    }
                }
                .pickerStyle(.segmented)
            }
            FieldError(message: viewModel.errorMessage)
            SheetButtons(isSaving: viewModel.isSaving, canSave: true, saveTitle: viewModel.isEditing ? "trends.edit.save" : "trends.new.save",
                         onSave: onSave, onCancel: onCancel)
        }
        .padding(20)
        .frame(width: 440)
    }
}
