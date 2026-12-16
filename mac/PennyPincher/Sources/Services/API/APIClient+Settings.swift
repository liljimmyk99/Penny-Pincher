import Foundation

extension APIClient: SettingsAPI {
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account {
        let body = Components.Schemas.MeUpdate(
            displayName: changes.displayName.map { $0 ?? JSONNullMiddleware.marker },
            email: changes.email.map { $0 ?? JSONNullMiddleware.marker }
        )
        return try await perform { Account(try await client.updateMe(body: .json(body)).ok.body.json) }
    }

    func sessions() async throws(APIError) -> [UserSession] {
        try await perform { try await client.listSessions().ok.body.json.items.map(UserSession.init) }
    }

    func revokeSession(id: String) async throws(APIError) {
        try await perform { _ = try await client.revokeSession(path: .init(id: id)).noContent }
    }

    func revokeOtherSessions() async throws(APIError) -> Int {
        try await perform { try await client.revokeOtherSessions(query: .init(others: true)).ok.body.json.revoked }
    }

    func preferences() async throws(APIError) -> Preferences {
        try await perform { Preferences(try await client.getPreferences().ok.body.json) }
    }

    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences {
        try await perform {
            Preferences(try await client.updatePreferences(body: .json(update.schema)).ok.body.json)
        }
    }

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
    init(_ session: Components.Schemas.Session) {
        self.init(id: session.id, createdAt: session.createdAt.value1, endsAt: session.endsAt.value1,
                  lastUsedAt: session.lastUsedAt.value1, isCurrent: session.current,
                  client: Client(rawValue: session.client.rawValue) ?? .unknown)
    }
}

extension Preferences {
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
