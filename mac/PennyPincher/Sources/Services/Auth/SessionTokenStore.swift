import Foundation
import Security

/// Where the token bytes live. The app uses the Keychain; tests use memory.
protocol TokenBacking: Sendable {
    /// Reads the stored token.
    /// - Returns: The token, or nil when there is none or it can't be read.
    func read() -> String?
    /// Stores a token in place of any other.
    /// - Parameter token: The session token.
    func write(_ token: String)
    /// Removes the stored token, if any.
    func delete()
}

/// The only reader and writer of the session token (mac/AGENTS.md). Requests
/// read it through `token`, so a replaced token (after a password change) is
/// used at once.
final class SessionTokenStore: Sendable {
    private let backing: any TokenBacking
    private let lock = NSLock()
    nonisolated(unsafe) private var cached: String?

    /// Reads the token kept from an earlier launch, once; later reads come from memory.
    /// - Parameter backing: Where the token is kept; the Keychain by default.
    init(backing: any TokenBacking = KeychainTokenBacking()) {
        self.backing = backing
        cached = backing.read()
    }

    var token: String? {
        lock.withLock { cached }
    }

    /// Replaces the token, in memory and in the backing.
    /// - Parameter token: The new session token.
    func save(_ token: String) {
        lock.withLock {
            cached = token
            backing.write(token)
        }
    }

    /// Forgets the token, in memory and in the backing.
    func clear() {
        lock.withLock {
            cached = nil
            backing.delete()
        }
    }
}

/// The data-protection Keychain (needs the app's keychain access group).
struct KeychainTokenBacking: TokenBacking {
    var service = "app.pennypincher.session"
    var account = "token"

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account,
         kSecUseDataProtectionKeychain as String: true]
    }

    /// Reads the Keychain item.
    /// - Returns: The token, or nil when there is no item or the Keychain refuses.
    func read() -> String? {
        var query = query
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// Updates the Keychain item, or adds it: readable after the first unlock and only on this Mac.
    /// A Keychain error is ignored, so the session then lasts only until the app quits.
    /// - Parameter token: The session token.
    func write(_ token: String) {
        let data = Data(token.utf8)
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var add = query
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    /// Deletes the Keychain item. A missing item is fine.
    func delete() {
        SecItemDelete(query as CFDictionary)
    }
}

/// For tests and previews: nothing touches the Keychain.
final class MemoryTokenBacking: TokenBacking {
    private let lock = NSLock()
    nonisolated(unsafe) private var value: String?

    /// Creates the backing.
    /// - Parameter token: The token from an "earlier launch", or nil for none.
    init(_ token: String? = nil) { value = token }

    /// Reads the token.
    /// - Returns: The token, or nil when there is none.
    func read() -> String? { lock.withLock { value } }
    /// Replaces the token.
    /// - Parameter token: The new token.
    func write(_ token: String) { lock.withLock { value = token } }
    /// Removes the token.
    func delete() { lock.withLock { value = nil } }
}
