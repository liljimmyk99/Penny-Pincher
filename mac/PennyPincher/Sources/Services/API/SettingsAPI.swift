/// Settings › Account and Layout: the profile, sessions and preferences.
/// A protocol so view models can be tested without a server.
protocol SettingsAPI: Sendable {
    /// Sends only the fields being changed. Answers the updated account.
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account
    /// Every session that has not ended, newest first.
    func sessions() async throws(APIError) -> [UserSession]
    /// Revoking the current session signs this Mac out.
    func revokeSession(id: String) async throws(APIError)
    /// Signs out every session except this one; answers how many.
    func revokeOtherSessions() async throws(APIError) -> Int
    func preferences() async throws(APIError) -> Preferences
    /// Sends only the fields being changed; answers every preference.
    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences
    /// Danger zone: `confirm` must be exactly `DELETE` (else `confirmation_required`);
    /// `import_in_progress` while an import runs. Keeps the login, categories,
    /// income sources and settings.
    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult
}
