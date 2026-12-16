import SwiftUI

/// Settings › Preferences: formats with a live preview, and what Summary opens on.
/// Each choice is saved at once.
struct PreferencesSectionView: View {
    @Bindable var viewModel: PreferencesSettingsViewModel

    var body: some View {
        Form {
            Section {
                PreferencesPreviewRow(text: viewModel.previewText)
                Picker("preferences.symbol", selection: $viewModel.currencySymbol) {
                    ForEach(viewModel.symbolOptions) { option in
                        Text(verbatim: option.title).tag(option.symbol)
                    }
                }
                Picker("preferences.numberFormat", selection: $viewModel.numberFormat) {
                    ForEach(Preferences.NumberFormat.allCases, id: \.self) { format in
                        Text(verbatim: format.title).tag(format)
                    }
                }
                Picker("preferences.dateFormat", selection: $viewModel.dateFormat) {
                    ForEach(Preferences.DateFormat.allCases, id: \.self) { format in
                        Text(format.title).tag(format)
                    }
                }
                Picker("preferences.weekStart", selection: $viewModel.weekStart) {
                    ForEach(Preferences.WeekStart.allCases, id: \.self) { day in
                        Text(day.title).tag(day)
                    }
                }
            } header: {
                Text("preferences.formats")
            } footer: {
                Text("preferences.formats.footer")
                    .foregroundStyle(.secondary)
            }
            Section {
                Picker("preferences.openOn", selection: $viewModel.openOn) {
                    ForEach(Preferences.OpenOn.allCases, id: \.self) { screen in
                        Text(screen.title).tag(screen)
                    }
                }
                Picker("preferences.landing", selection: $viewModel.landingMonth) {
                    ForEach(Preferences.LandingMonth.allCases, id: \.self) { landing in
                        Text(landing.title).tag(landing)
                    }
                }
                .pickerStyle(.segmented)
                Text("preferences.landing.hint")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Picker("preferences.incomeView", selection: $viewModel.incomeView) {
                    ForEach(Preferences.IncomeView.allCases, id: \.self) { view in
                        Text(view.title).tag(view)
                    }
                }
                .pickerStyle(.segmented)
                Toggle("preferences.showCents", isOn: $viewModel.showCents)
                Toggle("preferences.compareLastMonth", isOn: $viewModel.compareLastMonth)
                Toggle("preferences.showUnconfirmed", isOn: $viewModel.showUnconfirmed)
                FieldError(message: viewModel.errorMessage)
            } header: {
                Text("preferences.defaults")
            } footer: {
                Text("preferences.defaults.footer")
                    .foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .task(load)
    }
}
