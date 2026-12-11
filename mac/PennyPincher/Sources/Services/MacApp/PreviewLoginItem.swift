#if DEBUG
/// A login item for SwiftUI previews only: it never touches the system.
final class PreviewLoginItem: LoginItemService {
    var status: LoginItemStatus

    init(status: LoginItemStatus = .disabled) {
        self.status = status
    }

    func register() throws { status = .enabled }
    func unregister() throws { status = .disabled }
    func openSystemSettings() {}
}
#endif
