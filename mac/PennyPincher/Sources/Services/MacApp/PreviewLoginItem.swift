#if DEBUG
/// A login item for SwiftUI previews only: it never touches the system.
final class PreviewLoginItem: LoginItemService {
    var status: LoginItemStatus

    /// Creates the fake.
    /// - Parameter status: What it reports at first.
    init(status: LoginItemStatus = .disabled) {
        self.status = status
    }

    /// Reports the item as enabled from now on.
    /// - Throws: Never; the protocol requires the declaration.
    func register() throws { status = .enabled }
    /// Reports the item as disabled from now on.
    /// - Throws: Never; the protocol requires the declaration.
    func unregister() throws { status = .disabled }
    /// Does nothing.
    func openSystemSettings() {}
}
#endif
