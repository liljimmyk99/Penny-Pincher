import SwiftUI

/// Settings › Account › Profile: display name and email. The username can't change.
struct ProfileFormSection: View {
    let username: String
    @Binding var displayName: String
    @Binding var email: String
    let error: String?
    let saved: Bool
    let canSave: Bool
    let onEdited: () -> Void
    let onSave: () -> Void

    var body: some View {
        Section("settings.account.profile") {
            LabeledContent("settings.account.username", value: username)
            TextField("settings.account.displayName", text: $displayName, prompt: Text("settings.account.displayName.prompt"))
                .onChange(of: displayName, onEdited)
            TextField("settings.account.email", text: $email, prompt: Text("settings.account.email.prompt"))
                .textContentType(.emailAddress)
                .onChange(of: email, onEdited)
            HStack {
                FieldError(message: error)
                if saved {
                    Label("settings.account.saved", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(Color.income)
                        .font(.callout)
                }
                Spacer()
                Button("settings.account.save", action: onSave)
                    .disabled(!canSave)
                    .keyboardShortcut(.defaultAction)
            }
        }
    }
}
