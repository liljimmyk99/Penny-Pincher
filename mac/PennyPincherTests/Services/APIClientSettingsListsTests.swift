import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing
@testable import PennyPincher

@Suite("API client: Settings lists")
struct APIClientSettingsListsTests {
    /// A client over scripted answers, with a fixed token.
    /// - Parameter replies: The answers, one per request.
    /// - Returns: The client and its transport.
    private func client(_ replies: [ScriptedTransport.Reply]) -> (APIClient, ScriptedTransport) {
        let transport = ScriptedTransport(replies)
        let tokens = TokenLog()
        let client = APIClient(serverURL: URL(string: "https://spend.example.test")!,
                               token: { tokens.token() }, onSessionError: { _ in },
                               transport: transport)
        return (client, transport)
    }

    /// Reads a request's JSON body.
    /// - Parameters:
    ///   - transport: The transport that got it.
    ///   - index: Which request, from 0.
    /// - Returns: The JSON object.
    /// - Throws: When the request had no body or it isn't a JSON object.
    private func body(_ transport: ScriptedTransport, _ index: Int) throws -> [String: Any] {
        let data = try #require(transport.bodies[index])
        return try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    @Test("The merchant list asks for contains matches with counts, every page")
    func merchantList() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"items":[{"id":"m1","name":"Cafe","entry_count":4}],"next_cursor":"p2"}"#),
            .init(status: 200, json: #"{"items":[{"id":"m2","name":"Corner Cafe","entry_count":1}],"next_cursor":null}"#),
        ])
        let list = try await client.merchantList(search: " cafe ")
        #expect(list == [MerchantSummary(id: "m1", name: "Cafe", entryCount: 4),
                         MerchantSummary(id: "m2", name: "Corner Cafe", entryCount: 1)])
        let first = try #require(transport.requests[0].path)
        #expect(first.hasPrefix("/v1/merchants?"))
        #expect(first.contains("q=cafe") && first.contains("match=contains") && first.contains("include_counts=true"))
        #expect(transport.requests[1].path?.contains("cursor=p2") == true)
    }

    @Test("An empty search sends no q")
    func merchantListAll() async throws {
        let (client, transport) = client([.init(status: 200, json: #"{"items":[],"next_cursor":null}"#)])
        _ = try await client.merchantList(search: "")
        #expect(transport.requests[0].path?.contains("q=") == false)
    }

    @Test("Rename is a PATCH with the name; name_taken is passed on")
    func renameMerchant() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"id":"m1","name":"Coffee"}"#),
            .init(status: 409, json: errorJSON("name_taken")),
        ])
        let merchant = try await client.renameMerchant(id: "m1", name: "Coffee")
        #expect(merchant == Merchant(id: "m1", name: "Coffee"))
        #expect(transport.requests[0].method == .patch && transport.requests[0].path == "/v1/merchants/m1")
        #expect(try body(transport, 0)["name"] as? String == "Coffee")
        await #expect(throws: APIError.self) { _ = try await client.renameMerchant(id: "m1", name: "Cafe") }
    }

    @Test("Merge posts the ids, kept one first, and the name")
    func merge() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"merchant":{"id":"m1","name":"Cafe"},"entries_changed":5,"saved_trends_changed":1,"undo_id":"u1"}"#),
        ])
        let result = try await client.mergeMerchants(ids: ["m1", "m2"], name: "Cafe")
        #expect(result == MerchantMergeResult(merchant: Merchant(id: "m1", name: "Cafe"), entriesChanged: 5,
                                              savedTrendsChanged: 1, undoID: "u1"))
        #expect(transport.requests[0].method == .post && transport.requests[0].path == "/v1/merchants/merge")
        let sent = try body(transport, 0)
        #expect(sent["ids"] as? [String] == ["m1", "m2"])
        #expect(sent["name"] as? String == "Cafe")
    }

    @Test("Undo merge posts to the merge's id")
    func undoMerge() async throws {
        let (client, transport) = client([.init(status: 200, json: #"{"entries_changed":4,"saved_trends_changed":1}"#)])
        let result = try await client.undoMerchantMerge(id: "u1")
        #expect(result == MerchantMergeUndoResult(entriesChanged: 4, savedTrendsChanged: 1))
        #expect(transport.requests[0].method == .post && transport.requests[0].path == "/v1/merchants/merges/u1/undo")
    }

    @Test("Suggestions are pairs with counts; dismiss posts the two ids")
    func suggestions() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"items":[{"merchants":[{"id":"m1","name":"Cafe","entry_count":4},{"id":"m2","name":"Caffe","entry_count":1}]}]}"#),
            .init(status: 204),
        ])
        let pairs = try await client.merchantSuggestions()
        #expect(pairs == [MerchantSuggestion(first: MerchantSummary(id: "m1", name: "Cafe", entryCount: 4),
                                             second: MerchantSummary(id: "m2", name: "Caffe", entryCount: 1))])
        #expect(transport.requests[0].path == "/v1/merchants/suggestions")
        try await client.dismissMerchantSuggestion(ids: ["m1", "m2"])
        #expect(transport.requests[1].method == .post && transport.requests[1].path == "/v1/merchants/suggestions/dismiss")
        #expect(try body(transport, 1)["merchant_ids"] as? [String] == ["m1", "m2"])
    }

    @Test("The merchant list reads template item and saved trend counts")
    func merchantCounts() async throws {
        let (client, _) = client([.init(status: 200, json:
            #"{"items":[{"id":"m1","name":"Gym","entry_count":0,"template_item_count":2,"saved_trend_count":1}],"next_cursor":null}"#)])
        let list = try await client.merchantList(search: "")
        #expect(list == [MerchantSummary(id: "m1", name: "Gym", entryCount: 0, templateItemCount: 2, savedTrendCount: 1)])
        #expect(list[0].isInUse)
    }

    @Test("Delete sends DELETE for the merchant; one in use is merchant_in_use")
    func deleteMerchant() async throws {
        let (client, transport) = client([
            .init(status: 204),
            .init(status: 409, json: errorJSON("merchant_in_use")),
        ])
        try await client.deleteMerchant(id: "m1")
        #expect(transport.requests[0].method == .delete && transport.requests[0].path == "/v1/merchants/m1")
        do {
            try await client.deleteMerchant(id: "m2")
            Issue.record("expected merchant_in_use")
        } catch {
            #expect(error.code == "merchant_in_use")
        }
    }

    private static let templateJSON = #"{"id":"t1","name":"Typical","is_default":true,"expense_items":[],"income_items":[],"created_at":"2026-11-01T10:00:00Z","updated_at":"2026-11-02T10:00:00Z"}"#

    @Test("The template list carries the default and the last edit")
    func templateList() async throws {
        let (client, _) = client([
            .init(status: 200, json: #"{"items":[{"id":"t1","name":"Typical","is_default":true,"expense_item_count":2,"income_item_count":1,"created_at":"2026-11-01T10:00:00Z","updated_at":"2026-11-02T10:00:00Z"}]}"#),
        ])
        let list = try await client.templates()
        #expect(list.first?.isDefault == true && list.first?.itemCount == 3)
        #expect(list.first?.updatedAt == ISO8601DateFormatter().date(from: "2026-11-02T10:00:00Z"))
    }

    @Test("Set default sends is_default; restore posts to restore")
    func setDefaultAndRestore() async throws {
        let (client, transport) = client([
            .init(status: 200, json: Self.templateJSON),
            .init(status: 200, json: Self.templateJSON),
            .init(status: 409, json: errorJSON("restore_expired")),
        ])
        _ = try await client.setDefaultTemplate(id: "t1")
        #expect(transport.requests[0].method == .patch && transport.requests[0].path == "/v1/templates/t1")
        let sent = try body(transport, 0)
        #expect(sent["is_default"] as? Bool == true && sent["name"] == nil)

        _ = try await client.restoreTemplate(id: "t1")
        #expect(transport.requests[1].method == .post && transport.requests[1].path == "/v1/templates/t1/restore")
        do {
            _ = try await client.restoreTemplate(id: "t1")
            Issue.record("expected restore_expired")
        } catch {
            #expect(error.code == "restore_expired")
        }
    }

    @Test("Recolour sends the colour, and null to clear it")
    func recolor() async throws {
        let category = #"{"id":"c1","name":"Other","color":null,"is_saving":false,"is_protected":true,"sort_order":7,"created_at":"2026-11-01T10:00:00Z","updated_at":"2026-11-01T10:00:00Z"}"#
        let (client, transport) = client([.init(status: 200, json: category), .init(status: 200, json: category)])
        _ = try await client.recolorCategory(id: "c1", color: "#2DD4BF")
        #expect(transport.requests[0].method == .patch && transport.requests[0].path == "/v1/categories/c1")
        #expect(try body(transport, 0)["color"] as? String == "#2DD4BF")
        _ = try await client.recolorCategory(id: "c1", color: nil)
        let cleared = try body(transport, 1)
        #expect(cleared["color"] is NSNull && cleared.count == 1)
    }

    @Test("Delete all data sends the typed word and reads the counts")
    func deleteAll() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"expenses":3,"income_entries":1,"templates":2,"merchants":4,"saved_trends":0,"imports":1}"#),
            .init(status: 409, json: errorJSON("import_in_progress")),
        ])
        let result = try await client.deleteAllData(confirm: "DELETE")
        #expect(result == DeleteAllDataResult(expenses: 3, incomeEntries: 1, templates: 2, merchants: 4,
                                              savedTrends: 0, imports: 1))
        #expect(transport.requests[0].method == .delete && transport.requests[0].path == "/v1/me/data")
        #expect(try body(transport, 0)["confirm"] as? String == "DELETE")
        do {
            _ = try await client.deleteAllData(confirm: "DELETE")
            Issue.record("expected import_in_progress")
        } catch {
            #expect(error.code == "import_in_progress")
        }
    }
}
