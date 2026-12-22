import Foundation

extension APIClient: SettingsAPI {
    /// Changes the profile; a cleared field goes out as `null` (`JSONNullMiddleware`).
    /// - Parameter changes: The fields to set or clear.
    /// - Returns: The updated account.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account {
        let body = Components.Schemas.MeUpdate(
            displayName: changes.displayName.map { $0 ?? JSONNullMiddleware.marker },
            email: changes.email.map { $0 ?? JSONNullMiddleware.marker }
        )
        return try await perform { Account(try await client.updateMe(body: .json(body)).ok.body.json) }
    }

    /// Lists where the user is signed in (`GET /v1/sessions`).
    /// - Returns: The sessions that have not ended, newest first.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func sessions() async throws(APIError) -> [UserSession] {
        try await perform { try await client.listSessions().ok.body.json.items.map(UserSession.init) }
    }

    /// Signs one session out.
    /// - Parameter id: The session.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revokeSession(id: String) async throws(APIError) {
        try await perform { _ = try await client.revokeSession(path: .init(id: id)).noContent }
    }

    /// Signs out every session but this one.
    /// - Returns: How many were signed out.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revokeOtherSessions() async throws(APIError) -> Int {
        try await perform { try await client.revokeOtherSessions(query: .init(others: true)).ok.body.json.revoked }
    }

    /// Reads the preferences.
    /// - Returns: Every preference; the defaults for a user who never changed them.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func preferences() async throws(APIError) -> Preferences {
        try await perform { Preferences(try await client.getPreferences().ok.body.json) }
    }

    /// Changes some preferences.
    /// - Parameter update: The preferences to set; nil ones stay.
    /// - Returns: Every preference afterwards.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences {
        try await perform {
            Preferences(try await client.updatePreferences(body: .json(update.schema)).ok.body.json)
        }
    }

    /// Deletes everything the user entered. It can't be undone.
    /// - Parameter confirm: What the person typed; must be exactly `DELETE`.
    /// - Returns: How many rows of each kind were removed.
    /// - Throws: `APIError`, with `confirmation_required` or `import_in_progress` when it is
    ///   refused.
    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult {
        try await perform {
            let body = try await client.deleteAllData(body: .json(.init(confirm: confirm))).ok.body.json
            return DeleteAllDataResult(expenses: body.expenses, incomeEntries: body.incomeEntries,
                                       templates: body.templates, merchants: body.merchants,
                                       savedTrends: body.savedTrends, imports: body.imports)
        }
    }
}

extension UserSession {
    /// Maps a session. An unknown client reads as `.unknown`.
    /// - Parameter session: The API's session.
    init(_ session: Components.Schemas.Session) {
        self.init(id: session.id, createdAt: session.createdAt.value1, endsAt: session.endsAt.value1,
                  lastUsedAt: session.lastUsedAt.value1, isCurrent: session.current,
                  client: Client(rawValue: session.client.rawValue) ?? .unknown)
    }
}

extension Preferences {
    /// Maps the preferences. A value the app doesn't know reads as that preference's default.
    /// - Parameter prefs: The API's preferences.
    init(_ prefs: Components.Schemas.Preferences) {
        self.init(
            currencySymbol: prefs.currencySymbol.value1,
            numberFormat: NumberFormat(rawValue: prefs.numberFormat.value1.rawValue) ?? .commaDot,
            dateFormat: DateFormat(rawValue: prefs.dateFormat.value1.rawValue) ?? .mdy,
            weekStart: WeekStart(rawValue: prefs.weekStart.value1.rawValue) ?? .sunday,
            landingMonth: LandingMonth(rawValue: prefs.landingMonth.value1.rawValue) ?? .current,
            lastViewedMonth: prefs.lastViewedMonth,
            incomeView: IncomeView(rawValue: prefs.incomeView.value1.rawValue) ?? .net,
            navCollapsed: prefs.navCollapsed,
            openOn: OpenOn(rawValue: prefs.openOn.value1.rawValue) ?? .summary,
            showCents: prefs.showCents,
            compareLastMonth: prefs.compareLastMonth,
            showUnconfirmed: prefs.showUnconfirmed
        )
    }
}

extension PreferencesUpdate {
    var schema: Components.Schemas.PreferencesUpdate {
        Components.Schemas.PreferencesUpdate(
            currencySymbol: currencySymbol,
            numberFormat: numberFormat.flatMap { .init(rawValue: $0.rawValue) },
            dateFormat: dateFormat.flatMap { .init(rawValue: $0.rawValue) },
            weekStart: weekStart.flatMap { .init(rawValue: $0.rawValue) },
            landingMonth: landingMonth.flatMap { .init(rawValue: $0.rawValue) },
            lastViewedMonth: lastViewedMonth.map { $0 ?? JSONNullMiddleware.marker },
            incomeView: incomeView.flatMap { .init(rawValue: $0.rawValue) },
            navCollapsed: navCollapsed,
            openOn: openOn.flatMap { .init(rawValue: $0.rawValue) },
            showCents: showCents,
            compareLastMonth: compareLastMonth,
            showUnconfirmed: showUnconfirmed
        )
    }
}
