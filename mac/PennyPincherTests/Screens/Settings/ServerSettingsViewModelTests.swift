import Foundation
import Testing
@testable import PennyPincher

@MainActor
@Suite("Settings: Server")
struct ServerSettingsViewModelTests {
    let health = FakeHealthChecker(["https://spend.example.test": ServerHealth(isHealthy: true, version: "1.2.3")])
    let current = URL(string: "https://spend.example.test")!

    @Test("Shows Connected with the API version, or Unreachable")
    func status() async {
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0")
        await viewModel.check()
        #expect(viewModel.status == .connected(version: "1.2.3"))
        #expect(viewModel.apiVersion == "1.2.3")
        #expect(!viewModel.isOffline)

        health.set("https://spend.example.test", nil)
        await viewModel.check()
        #expect(viewModel.status == .unreachable)
        #expect(viewModel.isOffline)
        #expect(viewModel.apiVersion == "—")
    }

    @Test("A degraded server reports its version")
    func degraded() async {
        health.set("https://spend.example.test", ServerHealth(isHealthy: false, version: "1.2.3"))
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0")
        await viewModel.check()
        #expect(viewModel.status == .degraded(version: "1.2.3"))
    }

    @Test("Test connection checks the typed address when it is valid")
    func testTyped() async {
        health.set("https://other.example.test", ServerHealth(isHealthy: true, version: "2.0.0"))
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0")
        viewModel.address = "https://other.example.test"
        await viewModel.testConnection()
        #expect(viewModel.status == .connected(version: "2.0.0"))
        #expect(health.checked.last?.absoluteString == "https://other.example.test")
    }

    @Test("Refuses an address that isn't https (except this Mac) or isn't an address", arguments: [
        ("http://spend.example.test", "Use an https address. Plain http works only for a server on this Mac."),
        ("not a url", "Enter a full address, such as https://spend.example.com."),
        ("ftp://spend.example.test", "Enter a full address, such as https://spend.example.com."),
    ])
    func refuses(address: String, message: String) async {
        var changed: [URL] = []
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0") { changed.append($0) }
        viewModel.address = address
        viewModel.requestSave()
        #expect(viewModel.addressError == message)
        #expect(!viewModel.confirmsChange)
        #expect(changed.isEmpty)
    }

    @Test("Saving a new address asks first, then signs out and switches")
    func save() async {
        var changed: [URL] = []
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0") { changed.append($0) }
        #expect(!viewModel.canSave)
        viewModel.address = " http://localhost:8080 "
        #expect(viewModel.canSave)
        viewModel.requestSave()
        #expect(viewModel.confirmsChange)
        #expect(viewModel.confirmMessage.contains("http://localhost:8080"))
        #expect(changed.isEmpty)

        await viewModel.confirmSave()
        #expect(changed.map(\.absoluteString) == ["http://localhost:8080"])
        #expect(viewModel.serverURL?.absoluteString == "http://localhost:8080")
        #expect(!viewModel.hasChanges)
    }

    @Test("Revert puts back the address in use")
    func revert() {
        let viewModel = ServerSettingsViewModel(serverURL: current, health: health, appVersion: "0.1.0")
        viewModel.address = "https://elsewhere.example.test"
        viewModel.revert()
        #expect(viewModel.address == "https://spend.example.test")
    }

    @Test("App version from the bundle")
    func appVersion() {
        #expect(!ServerSettingsViewModel.appVersion().isEmpty)
    }
}
