import SwiftUI

/// Merchant, amount, category, date and note. Return anywhere saves.
struct QuickAddForm: View {
    @Bindable var viewModel: QuickAddViewModel
    var focus: FocusState<ExpenseField?>.Binding

    var body: some View {
        Form {
            TextField("quickAdd.merchant", text: $viewModel.merchant, prompt: Text("add.merchant.prompt"))
                .textInputSuggestions {
                    ForEach(viewModel.suggestions) { merchant in
                        Text(merchant.suggestionLabel(categories: viewModel.categories))
                            .textInputCompletion(merchant.name)
                    }
                }
                .focused(focus, equals: .merchant)
            FieldError(message: viewModel.error(.merchant))
            MoneyField(title: "quickAdd.amount", text: $viewModel.amount, invalid: viewModel.error(.amount) != nil)
                .focused(focus, equals: .amount)
            FieldError(message: viewModel.error(.amount))
            CategoryPicker(title: "quickAdd.category", categories: viewModel.categories, selection: $viewModel.categoryID)
            FieldError(message: viewModel.error(.category))
            DatePicker("quickAdd.date", selection: $viewModel.date.calendarDate, displayedComponents: .date)
            FieldError(message: viewModel.error(.date))
            TextField("quickAdd.note", text: $viewModel.note, prompt: Text("quickAdd.note.prompt"))
                .focused(focus, equals: .note)
            FieldError(message: viewModel.error(.note))
        }
        .textFieldStyle(.roundedBorder)
    }
}
