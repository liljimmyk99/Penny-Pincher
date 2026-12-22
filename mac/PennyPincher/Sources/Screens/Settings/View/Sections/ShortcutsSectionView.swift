import SwiftUI

/// Settings › Keyboard Shortcuts: every shortcut, grouped and searchable. It is also what
/// Help ▸ Keyboard Shortcuts (⌘/) opens. Works signed out.
struct ShortcutsSectionView: View {
    @State private var query = ""

    var body: some View {
        Form {
            Section {
                TextField("shortcuts.search", text: $query)
            }
            ForEach(MacShortcut.matching(query)) { group in
                Section {
                    ForEach(group.shortcuts) { shortcut in
                        LabeledContent {
                            Text(verbatim: shortcut.keys).monospaced()
                        } label: {
                            Text(shortcut.label)
                        }
                    }
                } header: {
                    Text(group.title)
                }
            }
        }
        .formStyle(.grouped)
    }
}

#if DEBUG
#Preview("Keyboard shortcuts", traits: .dark) {
    ShortcutsSectionView()
}
#endif
