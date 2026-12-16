extension APIClient: MerchantsAPI {
    /// The largest page the API serves.
    private static let merchantPage = 1000

    func similarMerchants(name: String) async throws(APIError) -> [String] {
        try await perform { try await client.similarMerchants(query: .init(name: name)).ok.body.json.similar }
    }

    func merchantList(search: String) async throws(APIError) -> [MerchantSummary] {
        let text = search.trimmingCharacters(in: .whitespacesAndNewlines)
        var items: [MerchantSummary] = []
        var cursor: String?
        repeat {
            let page = cursor
            let body = try await perform {
                try await client.listMerchants(query: .init(
                    q: text.isEmpty ? nil : text, match: .contains, includeCounts: true,
                    limit: Self.merchantPage, cursor: page
                )).ok.body.json
            }
            items += body.items.map(MerchantSummary.init)
            cursor = body.nextCursor
        } while cursor != nil
        return items
    }

    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion] {
        try await perform {
            try await client.listMerchantSuggestions().ok.body.json.items.compactMap { item in
                guard item.merchants.count == 2 else { return nil }
                return MerchantSuggestion(first: MerchantSummary(item.merchants[0]), second: MerchantSummary(item.merchants[1]))
            }
        }
    }

    func dismissMerchantSuggestion(ids: [String]) async throws(APIError) {
        try await perform {
            _ = try await client.dismissMerchantSuggestion(body: .json(.init(merchantIds: ids))).noContent
        }
    }

    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant {
        try await perform {
            Merchant(try await client.renameMerchant(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult {
        try await perform {
            let body = try await client.mergeMerchants(body: .json(.init(ids: ids, name: .init(value1: name)))).ok.body.json
            return MerchantMergeResult(merchant: Merchant(body.merchant), entriesChanged: body.entriesChanged,
                                       savedTrendsChanged: body.savedTrendsChanged, undoID: body.undoId.value1)
        }
    }

    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult {
        try await perform {
            let body = try await client.undoMerchantMerge(path: .init(id: id)).ok.body.json
            return MerchantMergeUndoResult(entriesChanged: body.entriesChanged, savedTrendsChanged: body.savedTrendsChanged)
        }
    }

    func deleteMerchant(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteMerchant(path: .init(id: id)).noContent }
    }
}

extension MerchantSummary {
    init(_ schema: Components.Schemas.Merchant) {
        self.init(id: schema.id, name: schema.name, entryCount: schema.entryCount ?? 0,
                  templateItemCount: schema.templateItemCount ?? 0, savedTrendCount: schema.savedTrendCount ?? 0)
    }
}
