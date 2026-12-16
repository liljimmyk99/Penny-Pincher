import SwiftUI

/// A merchant or note trend's category options: narrow it to one category, or
/// split it by category. Each is disabled while the other is in use.
struct NewTrendCategoryOptions: View {
    @Bindable var viewModel: NewTrendViewModel

    var body: some View {
        Picker("trends.new.filterCategory", selection: $viewModel.filterCategoryID) {
            Text("trends.new.anyCategory").tag("")
            ForEach(viewModel.categories) { category in
                Text(category.name).tag(category.id)
            }
        }
        .disabled(!viewModel.canPickFilterCategory)
        Toggle("trends.new.split", isOn: $viewModel.splitByCategory)
            .disabled(!viewModel.canSplit)
            .help(Text("trends.new.split.help"))
        FieldError(message: viewModel.error(.filter))
    }
}
