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

    /// Creates the fake.
    /// - Parameter status: The status to start with.
    init(status: LoginItemStatus = .disabled) {
        self.status = status
    }

    /// Records the call and moves to `statusAfterRegister`.
    /// - Throws: `LoginItemFailure` when `fails` is set.
    func register() throws {
        calls.append("register")
        if fails { throw LoginItemFailure() }
        status = statusAfterRegister
    }

    /// Records the call and turns the item off.
    /// - Throws: `LoginItemFailure` when `fails` is set.
    func unregister() throws {
        calls.append("unregister")
        if fails { throw LoginItemFailure() }
        status = .disabled
    }

    /// Records the call only.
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

    /// Counts the start and keeps the handler for `press(_:)`.
    /// - Parameter handler: Gets each key; returns whether it was used.
    func start(_ handler: @escaping @MainActor (KeyPress) -> Bool) {
        starts += 1
        self.handler = handler
    }

    /// Drops the handler.
    func stop() {
        handler = nil
    }

    /// Sends a key as the monitor would; returns whether it was used.
    /// - Parameter press: The key.
    /// - Returns: Whether the handler used it; false when nothing is listening.
    @discardableResult
    func press(_ press: KeyPress) -> Bool {
        handler?(press) ?? false
    }
}
