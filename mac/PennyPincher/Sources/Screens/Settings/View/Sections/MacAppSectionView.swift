import AppKit
import SwiftUI

/// Settings › Mac app: launch at login, the menu bar quick add and its shortcut.
struct MacAppSectionView: View {
    @Bindable var viewModel: MacAppSettingsViewModel

    var body: some View {
        Form {
            Section {
                Toggle("settings.macApp.launchAtLogin", isOn: $viewModel.launchAtLogin)
                    .disabled(!viewModel.canChangeLaunchAtLogin)
                if viewModel.needsApproval {
                    LoginItemApprovalNotice(onOpen: openLoginItems)
                }
                FieldError(message: viewModel.errorMessage)
            } footer: {
                Text("settings.macApp.launchAtLogin.footer")
                    .foregroundStyle(.secondary)
            }
            Section {
                Toggle("settings.macApp.quickAdd", isOn: $viewModel.quickAddEnabled)
                LabeledContent("settings.macApp.shortcut") {
                    ShortcutRecorderField(
                        title: viewModel.recorderTitle,
                        value: viewModel.recorderAccessibilityValue,
                        isRecording: viewModel.isRecording,
                        canClear: viewModel.hasShortcut,
                        onToggle: toggleRecording,
                        onClear: clearShortcut
                    )
                }
                .disabled(!viewModel.quickAddEnabled)
                FieldError(message: viewModel.recorderHint)
            } footer: {
                Text("settings.macApp.quickAdd.footer")
                    .foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .onAppear(perform: refresh)
        .onDisappear(perform: stopRecording)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification), perform: becameActive)
    }
}
