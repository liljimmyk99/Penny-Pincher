/// Settings › Account and Layout: the profile, sessions and preferences.
/// A protocol so view models can be tested without a server.
protocol SettingsAPI: Sendable {
    /// Sends only the fields being changed. Answers the updated account.
    /// - Parameter changes: The display name and email to set or clear.
    /// - Returns: The updated account.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updateMe(_ changes: AccountChanges) async throws(APIError) -> Account
    /// Every session that has not ended, newest first.
    /// - Returns: The sessions, this Mac's own included.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func sessions() async throws(APIError) -> [UserSession]
    /// Revoking the current session signs this Mac out.
    /// - Parameter id: The session to sign out.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revokeSession(id: String) async throws(APIError)
    /// Signs out every session except this one; answers how many.
    /// - Returns: How many sessions were signed out.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func revokeOtherSessions() async throws(APIError) -> Int
    /// The person's preferences.
    /// - Returns: Every preference; the defaults for a user who never changed them.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func preferences() async throws(APIError) -> Preferences
    /// Sends only the fields being changed; answers every preference.
    /// - Parameter update: The preferences to set; nil ones stay.
    /// - Returns: The preferences afterwards.
    /// - Throws: `APIError` when the server refuses it or can't be reached.
    func updatePreferences(_ update: PreferencesUpdate) async throws(APIError) -> Preferences
    /// Danger zone: `confirm` must be exactly `DELETE` (else `confirmation_required`);
    /// `import_in_progress` while an import runs. Keeps the login, categories,
    /// income sources and settings.
    /// - Parameter confirm: What the person typed.
    /// - Returns: How many rows of each kind were removed.
    /// - Throws: `APIError` with one of those codes, or when the server can't be reached.
    func deleteAllData(confirm: String) async throws(APIError) -> DeleteAllDataResult
}
