import Foundation
@testable import PennyPincher

struct LoginItemFailure: Error {}

/// A login item that records calls instead of touching the system.
@MainActor
final class FakeLoginItem: LoginItemService {
    var status: LoginItemStatus
    /// What `register()` leaves the status at (macOS may want approval).
    var statusAfterRegister: LoginItemStatus = .enabled
    var fails = false
    private(set) var calls: [String] = []

    init(status: LoginItemStatus = .disabled) {
        self.status = status
    }

    func register() throws {
        calls.append("register")
        if fails { throw LoginItemFailure() }
        status = statusAfterRegister
    }

    func unregister() throws {
        calls.append("unregister")
        if fails { throw LoginItemFailure() }
        status = .disabled
    }

    func openSystemSettings() {
        calls.append("openSystemSettings")
    }
}

/// Key capture the tests drive by hand.
@MainActor
final class FakeKeyCapture: KeyCapturing {
    private(set) var handler: ((KeyPress) -> Bool)?
    private(set) var starts = 0

    var isListening: Bool { handler != nil }

    func start(_ handler: @escaping @MainActor (KeyPress) -> Bool) {
        starts += 1
        self.handler = handler
    }

    func stop() {
        handler = nil
    }

    /// Sends a key as the monitor would; returns whether it was used.
    @discardableResult
    func press(_ press: KeyPress) -> Bool {
        handler?(press) ?? false
    }
}
