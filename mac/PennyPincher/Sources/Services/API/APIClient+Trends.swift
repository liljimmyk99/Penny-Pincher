extension APIClient: TrendsAPI {
    /// Lists the saved trends.
    /// - Returns: The trends, in the user's order.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func savedTrends() async throws(APIError) -> [SavedTrend] {
        try await perform { try await client.listSavedTrends().ok.body.json.items.map(SavedTrend.init) }
    }

    /// Saves a new trend.
    /// - Parameter draft: The trend's definition.
    /// - Returns: The saved trend.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func createSavedTrend(_ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        try await perform {
            SavedTrend(try await client.createSavedTrend(body: .json(draft.schema)).created.body.json)
        }
    }

    /// Replaces a saved trend's whole definition; fields it no longer uses go out as `null`.
    /// - Parameters:
    ///   - id: The trend.
    ///   - draft: The new definition.
    /// - Returns: The updated trend.
    /// - Throws: `APIError`, with `name_taken` for a name in use.
    func updateSavedTrend(id: String, _ draft: SavedTrendDraft) async throws(APIError) -> SavedTrend {
        try await perform {
            SavedTrend(try await client.updateSavedTrend(path: .init(id: id), body: .json(draft.updateSchema)).ok.body.json)
        }
    }

    /// Deletes a saved trend. No entry changes.
    /// - Parameter id: The trend.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func deleteSavedTrend(id: String) async throws(APIError) {
        try await perform { _ = try await client.deleteSavedTrend(path: .init(id: id)).noContent }
    }

    /// Charts a trend's filter (`GET /v1/trends/custom`).
    /// - Parameter query: The filter and date range.
    /// - Returns: The zero-filled months, per category too when split.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func customTrend(_ query: CustomTrendQuery) async throws(APIError) -> CustomTrend {
        try await perform {
            CustomTrend(try await client.getCustomTrend(query: .init(
                categoryId: query.categoryID,
                merchantId: query.merchantID,
                text: query.text,
                from: query.from,
                to: query.to,
                splitBy: query.splitByCategory ? .category : nil
            )).ok.body.json)
        }
    }

    /// Reads each category's monthly totals (`GET /v1/trends/by-category`).
    /// - Parameters:
    ///   - year: The year; the year before comes with it.
    ///   - labelID: Count only this label's expenses, or nil for everything.
    /// - Returns: The totals.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func categoryTrends(year: Int, labelID: String?) async throws(APIError) -> CategoryTrends {
        try await perform {
            CategoryTrends(try await client.getCategoryTrends(query: .init(year: year, labelId: labelID)).ok.body.json)
        }
    }
}

extension TrendMeasure {
    /// Maps a measure.
    /// - Parameter schema: The API's measure.
    init(_ schema: Components.Schemas.TrendMeasure) {
        self = schema == .count ? .count : .amount
    }

    var schema: Components.Schemas.TrendMeasure { self == .count ? .count : .amount }
}

extension TrendRange {
    /// Maps a time range.
    /// - Parameter schema: The API's range.
    init(_ schema: Components.Schemas.TrendRange) {
        switch schema {
        case .last3: self = .last3
        case .last6: self = .last6
        case .last12: self = .last12
        case .last24: self = .last24
        case .all: self = .all
        case .since: self = .since
        }
    }

    var schema: Components.Schemas.TrendRange {
        switch self {
        case .last3: .last3
        case .last6: .last6
        case .last12: .last12
        case .last24: .last24
        case .all: .all
        case .since: .since
        }
    }
}

extension TrendBucket {
    /// Maps one month of a custom trend.
    /// - Parameter schema: The API's bucket.
    init(_ schema: Components.Schemas.CustomTrendBucket) {
        self.init(period: schema.period, totalCents: Int(schema.totalCents), count: schema.count)
    }
}

extension CustomTrend {
    /// Maps a custom trend. `series` is empty unless it was split by category.
    /// - Parameter schema: The API's trend.
    init(_ schema: Components.Schemas.CustomTrend) {
        self.init(buckets: schema.buckets.map(TrendBucket.init),
                  series: (schema.series ?? []).map { series in
                      Series(categoryID: series.categoryId, totalCents: Int(series.totalCents.value1),
                             count: series.count, buckets: series.buckets.map(TrendBucket.init))
                  },
                  lastDate: schema.lastDate)
    }
}

extension SavedTrend.MatchType {
    /// Maps what a trend matches on.
    /// - Parameter schema: The API's match type.
    init(_ schema: Components.Schemas.TrendMatchType) {
        switch schema {
        case .merchant: self = .merchant
        case .category: self = .category
        case .note: self = .note
        }
    }

    var schema: Components.Schemas.TrendMatchType {
        switch self {
        case .merchant: .merchant
        case .category: .category
        case .note: .note
        }
    }
}

extension SavedTrend {
    /// Maps a saved trend.
    /// - Parameter schema: The API's saved trend.
    init(_ schema: Components.Schemas.SavedTrend) {
        self.init(id: schema.id, name: schema.name, matchType: MatchType(schema.matchType),
                  merchantID: schema.merchantId, categoryID: schema.categoryId, matchText: schema.matchText,
                  splitByCategory: schema.splitByCategory, range: TrendRange(schema.range), sinceDate: schema.sinceDate,
                  measure: TrendMeasure(schema.measure), sortOrder: schema.sortOrder)
    }
}

extension SavedTrendDraft {
    var schema: Components.Schemas.SavedTrendCreate {
        .init(name: name, matchType: matchType.schema,
              merchantId: matchType == .merchant ? merchantID : nil,
              categoryId: categoryID,
              matchText: matchType == .note ? matchText : nil,
              splitByCategory: splitByCategory ? true : nil,
              range: range.schema,
              sinceDate: range == .since ? sinceDate : nil,
              measure: measure.schema)
    }

    /// The whole definition, with an explicit `null` (JSONNullMiddleware) for
    /// every field the trend doesn't use, so a cleared narrowing category or
    /// since date is cleared on the server too.
    var updateSchema: Components.Schemas.SavedTrendUpdate {
        let null = JSONNullMiddleware.marker
        return .init(name: name, matchType: matchType.schema,
                     merchantId: matchType == .merchant ? merchantID ?? null : null,
                     categoryId: categoryID ?? null,
                     matchText: matchType == .note ? matchText ?? null : null,
                     splitByCategory: splitByCategory,
                     range: range.schema,
                     sinceDate: range == .since ? sinceDate ?? null : null,
                     measure: measure.schema)
    }
}

extension CategoryTrends.Series {
    /// Maps one category's totals, or all spending.
    /// - Parameter schema: The API's series.
    init(_ schema: Components.Schemas.CategoryTrendSeries) {
        self.init(categoryID: schema.categoryId, name: schema.name, color: schema.color, isSaving: schema.isSaving,
                  thisYearCents: Self.twelve(schema.thisYearCents), lastYearCents: Self.twelve(schema.lastYearCents))
    }

    /// Exactly twelve months, so screens can index any month safely.
    /// - Parameter values: The API's monthly totals in cents, January first.
    /// - Returns: Twelve totals; missing months are zero and extra ones are dropped.
    private static func twelve(_ values: [Int64]) -> [Int] {
        (0..<12).map { $0 < values.count ? Int(values[$0]) : 0 }
    }
}

extension CategoryTrends {
    /// Maps the per-category totals.
    /// - Parameter schema: The API's trends.
    init(_ schema: Components.Schemas.CategoryTrends) {
        self.init(year: Int(schema.year), allSpending: Series(schema.allSpending),
                  categories: schema.categories.map(Series.init))
    }
}
