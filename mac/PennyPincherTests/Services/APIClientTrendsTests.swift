import Foundation
import Testing
@testable import PennyPincher

@Suite("API client: trends")
struct APIClientTrendsTests {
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
    private func sentJSON(_ transport: ScriptedTransport, _ index: Int) throws -> [String: Any] {
        let data = try #require(transport.bodies[index])
        return try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    @Test("Saved trends decode each match type and measure")
    func savedTrends() async throws {
        let json = """
        {"items":[
         {"id":"t1","name":"Store","match_type":"merchant","merchant_id":"m1","category_id":null,"match_text":null,"split_by_category":false,"range":"last_12","since_date":null,"measure":"amount","sort_order":0,"created_at":"2026-10-01T10:00:00Z","updated_at":"2026-10-01T10:00:00Z"},
         {"id":"t2","name":"Notes","match_type":"note","merchant_id":null,"category_id":null,"match_text":"weekly","split_by_category":true,"range":"since","since_date":"2026-03-01","measure":"count","sort_order":1,"created_at":"2026-10-01T10:00:00Z","updated_at":"2026-10-01T10:00:00Z"}]}
        """
        let (client, transport) = client([.init(status: 200, json: json)])
        let trends = try await client.savedTrends()
        #expect(transport.requests[0].path == "/v1/saved-trends")
        #expect(trends.map(\.matchType) == [.merchant, .note])
        #expect(trends[0].merchantID == "m1" && trends[0].measure == .amount)
        #expect(trends[1].matchText == "weekly" && trends[1].measure == .count)
        #expect(!trends[0].splitByCategory && trends[0].range == .last12 && trends[0].sinceDate == nil)
        #expect(trends[1].splitByCategory && trends[1].range == .since && trends[1].sinceDate == "2026-03-01")
    }

    @Test("Creating a trend returns the saved trend")
    func create() async throws {
        let json = #"{"id":"t9","name":"Food","match_type":"category","merchant_id":null,"category_id":"c1","match_text":null,"split_by_category":false,"range":"last_6","since_date":null,"measure":"count","sort_order":3,"created_at":"2026-10-01T10:00:00Z","updated_at":"2026-10-01T10:00:00Z"}"#
        let (client, transport) = client([.init(status: 201, json: json)])
        let trend = try await client.createSavedTrend(
            SavedTrendDraft(name: "Food", matchType: .category, categoryID: "c1", range: .last6, measure: .count))
        #expect(transport.requests[0].path == "/v1/saved-trends")
        #expect(trend.id == "t9" && trend.categoryID == "c1" && trend.sortOrder == 3 && trend.range == .last6)
        let body = try sentJSON(transport, 0)
        #expect(body["range"] as? String == "last_6" && body["category_id"] as? String == "c1")
        #expect(body["split_by_category"] == nil && body["since_date"] == nil)
    }

    @Test("A narrowed merchant trend sends its category, a split one its flag, and since a date its date")
    func createWithFilters() async throws {
        let reply = #"{"id":"t9","name":"Fuel","match_type":"merchant","merchant_id":"m1","category_id":"c4","match_text":null,"split_by_category":false,"range":"since","since_date":"2026-03-01","measure":"amount","sort_order":3,"created_at":"2026-10-01T10:00:00Z","updated_at":"2026-10-01T10:00:00Z"}"#
        let (client, transport) = client([.init(status: 201, json: reply), .init(status: 201, json: reply)])
        _ = try await client.createSavedTrend(SavedTrendDraft(name: "Fuel", matchType: .merchant, merchantID: "m1",
                                                               categoryID: "c4", range: .since, sinceDate: "2026-03-01",
                                                               measure: .amount))
        _ = try await client.createSavedTrend(SavedTrendDraft(name: "Split", matchType: .merchant, merchantID: "m1",
                                                               splitByCategory: true, range: .all,
                                                               sinceDate: "2026-03-01", measure: .amount))
        let narrowed = try sentJSON(transport, 0)
        #expect(narrowed["merchant_id"] as? String == "m1" && narrowed["category_id"] as? String == "c4")
        #expect(narrowed["range"] as? String == "since" && narrowed["since_date"] as? String == "2026-03-01")
        let split = try sentJSON(transport, 1)
        #expect(split["split_by_category"] as? Bool == true && split["category_id"] == nil)
        #expect(split["range"] as? String == "all" && split["since_date"] == nil)
    }

    @Test("Editing a trend sends the whole definition, with null for every field it no longer uses")
    func update() async throws {
        let reply = #"{"id":"t9","name":"Notes","match_type":"note","merchant_id":null,"category_id":null,"match_text":"lunch","split_by_category":false,"range":"last_12","since_date":null,"measure":"count","sort_order":3,"created_at":"2026-10-01T10:00:00Z","updated_at":"2026-10-01T10:00:00Z"}"#
        let (client, transport) = client([.init(status: 200, json: reply), .init(status: 204, json: "")])
        let trend = try await client.updateSavedTrend(
            id: "t9", SavedTrendDraft(name: "Notes", matchType: .note, matchText: "lunch", measure: .count))
        #expect(transport.requests[0].method == .patch && transport.requests[0].path == "/v1/saved-trends/t9")
        #expect(trend.matchText == "lunch")
        let body = try sentJSON(transport, 0)
        #expect(body["name"] as? String == "Notes" && body["match_type"] as? String == "note")
        #expect(body["match_text"] as? String == "lunch" && body["measure"] as? String == "count")
        #expect(body["merchant_id"] is NSNull && body["category_id"] is NSNull && body["since_date"] is NSNull)
        #expect(body["split_by_category"] as? Bool == false && body["range"] as? String == "last_12")

        try await client.deleteSavedTrend(id: "t9")
        #expect(transport.requests[1].method == .delete && transport.requests[1].path == "/v1/saved-trends/t9")
    }

    @Test("A custom trend sends its filter and range and decodes the months")
    func custom() async throws {
        let json = #"{"group_by":"month","buckets":[{"period":"2026-09","total_cents":0,"count":0},{"period":"2026-10","total_cents":-1250,"count":2}],"last_date":null}"#
        let (client, transport) = client([.init(status: 200, json: json)])
        let trend = try await client.customTrend(
            CustomTrendQuery(merchantID: "m1", from: "2025-11-01", to: "2026-10-31"))
        let path = transport.requests[0].path ?? ""
        #expect(path.hasPrefix("/v1/trends/custom"))
        #expect(path.contains("merchant_id=m1") && path.contains("from=2025-11-01") && path.contains("to=2026-10-31"))
        #expect(!path.contains("category_id") && !path.contains("text=") && !path.contains("split_by"))
        #expect(trend == CustomTrend(buckets: [TrendBucket(period: "2026-09", totalCents: 0, count: 0),
                                               TrendBucket(period: "2026-10", totalCents: -1_250, count: 2)]))
    }

    @Test("A split custom trend asks for split_by=category and decodes each category and the last purchase")
    func customSplit() async throws {
        let json = #"{"group_by":"month","buckets":[{"period":"2026-10","total_cents":3000,"count":3}],"last_date":"2026-10-12","series":[{"category_id":"c3","total_cents":2000,"count":2,"buckets":[{"period":"2026-10","total_cents":2000,"count":2}]},{"category_id":"c4","total_cents":1000,"count":1,"buckets":[{"period":"2026-10","total_cents":1000,"count":1}]}]}"#
        let (client, transport) = client([.init(status: 200, json: json)])
        let trend = try await client.customTrend(
            CustomTrendQuery(merchantID: "m1", from: "2026-10-01", to: "2026-10-31", splitByCategory: true))
        #expect(transport.requests[0].path?.contains("split_by=category") == true)
        #expect(trend.lastDate == "2026-10-12")
        #expect(trend.series.map(\.categoryID) == ["c3", "c4"])
        #expect(trend.series[0].totalCents == 2_000 && trend.series[0].count == 2)
        #expect(trend.series[1].buckets == [TrendBucket(period: "2026-10", totalCents: 1_000, count: 1)])
    }

    @Test("Category trends decode all spending and every category's two years")
    func byCategory() async throws {
        let twelve = (1...12).map(String.init).joined(separator: ",")
        let zeros = Array(repeating: "0", count: 12).joined(separator: ",")
        let json = """
        {"year":2026,
         "all_spending":{"category_id":null,"name":"All spending","color":null,"is_saving":false,"this_year_cents":[\(twelve)],"last_year_cents":[\(zeros)]},
         "categories":[{"category_id":"c1","name":"Saving","color":"#112233","is_saving":true,"this_year_cents":[\(zeros)],"last_year_cents":[\(twelve)]}]}
        """
        let (client, transport) = client([.init(status: 200, json: json)])
        let trends = try await client.categoryTrends(year: 2026, labelID: nil)
        #expect(transport.requests[0].path?.contains("year=2026") == true)
        #expect(trends.year == 2026)
        #expect(trends.allSpending.categoryID == nil)
        #expect(trends.allSpending.thisYearCents == Array(1...12))
        #expect(trends.categories[0].isSaving && trends.categories[0].color == "#112233")
        #expect(trends.categories[0].lastYearCents[11] == 12)
    }

    @Test("Every merchant is read across pages")
    func allMerchants() async throws {
        let (client, transport) = client([
            .init(status: 200, json: #"{"items":[{"id":"m1","name":"Cafe"}],"next_cursor":"next"}"#),
            .init(status: 200, json: #"{"items":[{"id":"m2","name":"Store"}],"next_cursor":null}"#),
        ])
        let merchants = try await client.allMerchants()
        #expect(merchants.map(\.name) == ["Cafe", "Store"])
        #expect(transport.requests.count == 2)
        #expect(transport.requests[1].path?.contains("cursor=next") == true)
        #expect(transport.requests[0].path?.contains("q=") == false)
    }
}
