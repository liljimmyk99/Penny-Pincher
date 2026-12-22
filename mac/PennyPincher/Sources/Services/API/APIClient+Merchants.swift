extension APIClient: MerchantsAPI {
    /// The largest page the API serves.
    private static let merchantPage = 1000

    /// Finds stored names close to one that was typed.
    /// - Parameter name: The typed name.
    /// - Returns: The close names; empty when one matches exactly or none is close.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func similarMerchants(name: String) async throws(APIError) -> [String] {
        try await perform { try await client.similarMerchants(query: .init(name: name)).ok.body.json.similar }
    }

    /// Lists merchants with their counts, following the pages to the end.
    /// - Parameter search: Text anywhere in the name, trimmed; empty lists them all.
    /// - Returns: The merchants, sorted by name.
    /// - Throws: `APIError` when any page fails; the pages already read are dropped.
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

    /// Reads the pairs of merchants that look alike, at most 50.
    /// - Returns: The pairs, most entries first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func merchantSuggestions() async throws(APIError) -> [MerchantSuggestion] {
        try await perform {
            try await client.listMerchantSuggestions().ok.body.json.items.compactMap { item in
                guard item.merchants.count == 2 else { return nil }
                return MerchantSuggestion(first: MerchantSummary(item.merchants[0]), second: MerchantSummary(item.merchants[1]))
            }
        }
    }

    /// Stops a pair from being suggested again.
    /// - Parameter ids: The pair's two merchant ids, in either order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func dismissMerchantSuggestion(ids: [String]) async throws(APIError) {
        try await perform {
            _ = try await client.dismissMerchantSuggestion(body: .json(.init(merchantIds: ids))).noContent
        }
    }

    /// Renames a merchant on every entry that uses it.
    /// - Parameters:
    ///   - id: The merchant.
    ///   - name: The new name.
    /// - Returns: The renamed merchant.
    /// - Throws: `APIError`, with `name_taken` when another merchant has the name.
    func renameMerchant(id: String, name: String) async throws(APIError) -> Merchant {
        try await perform {
            Merchant(try await client.renameMerchant(path: .init(id: id), body: .json(.init(name: name))).ok.body.json)
        }
    }

    /// Merges merchants into the first one.
    /// - Parameters:
    ///   - ids: The merchants, the one to keep first; at least two.
    ///   - name: The kept merchant's name afterwards.
    /// - Returns: The kept merchant, how much moved to it, and the id for Undo.
    /// - Throws: `APIError`, with `name_taken` when a merchant outside the merge has the name.
    func mergeMerchants(ids: [String], name: String) async throws(APIError) -> MerchantMergeResult {
        try await perform {
            let body = try await client.mergeMerchants(body: .json(.init(ids: ids, name: .init(value1: name)))).ok.body.json
            return MerchantMergeResult(merchant: Merchant(body.merchant), entriesChanged: body.entriesChanged,
                                       savedTrendsChanged: body.savedTrendsChanged, undoID: body.undoId.value1)
        }
    }

    /// Undoes a merge.
    /// - Parameter id: The merge's `undoID`.
    /// - Returns: How many entries and saved trends moved back.
    /// - Throws: `APIError`, with `not_latest_batch`, `name_taken`, `restore_expired` or
    ///   `not_found` when it can't be undone.
    func undoMerchantMerge(id: String) async throws(APIError) -> MerchantMergeUndoResult {
        try await perform {
            let body = try await client.undoMerchantMerge(path: .init(id: id)).ok.body.json
            return MerchantMergeUndoResult(entriesChanged: body.entriesChanged, savedTrendsChanged: body.savedTrendsChanged)
        }
    }

    /// Deletes a merchant that nothing uses, with the saved trends that match it.
    /// - Parameter id: The merchant.
    /// - Throws: `APIError`, with `merchant_in_use` when entries or template items use it.
    func deleteMerchant(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteMerchant(path: .init(id: id)).noContent }
    }
}

extension MerchantSummary {
    /// Maps a merchant for the Settings list. Counts the API left out read as zero.
    /// - Parameter schema: The API's merchant, asked for with counts.
    init(_ schema: Components.Schemas.Merchant) {
        self.init(id: schema.id, name: schema.name, entryCount: schema.entryCount ?? 0,
                  templateItemCount: schema.templateItemCount ?? 0, savedTrendCount: schema.savedTrendCount ?? 0)
    }
}
