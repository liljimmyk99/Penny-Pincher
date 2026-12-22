import createClient from "openapi-fetch";
import { ApiError } from "../api/errors";
import type { paths } from "../api/schema.gen";
import type { AuthService, LoginResult } from "./types";

const STORAGE_KEY = "penny-pincher.session-token";

export interface ApiAuthOptions {
  baseUrl?: string;
  /** For tests. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** For tests. Defaults to `localStorage`. */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
}

/**
 * The real AuthService: calls `/v1/auth/*` and keeps the session token in
 * `localStorage` (30-day session, web/AGENTS.md). Only this file touches the token.
 * It uses its own plain client, because `auth/login` is sent without a token and
 * a wrong current password (401 `invalid_credentials`) must not sign anyone out.
 * @param opts - The API's address and test overrides.
 * @returns The service. Its calls throw `ApiError`, except `signOut`, which never fails.
 */
export function createApiAuth(opts: ApiAuthOptions = {}): AuthService {
  const client = createClient<paths>({
    baseUrl: opts.baseUrl ?? appOrigin(),
    // Resolve the global lazily so tests can stub it after this is created.
    fetch: (req) => (opts.fetch ?? globalThis.fetch)(req),
  });
  const storage = opts.storage ?? safeLocalStorage();

  /**
   * The stored session token.
   * @returns The token, or null when signed out or storage can't be read.
   */
  const read = () => {
    try {
      return storage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  };
  /**
   * Stores or forgets the session token. Never throws.
   * @param token - The new token, or null to remove it.
   */
  const write = (token: string | null) => {
    try {
      if (token) storage?.setItem(STORAGE_KEY, token);
      else storage?.removeItem(STORAGE_KEY);
    } catch {
      // Storage blocked: the token isn't kept anywhere, so the next request goes out without one.
    }
  };
  /**
   * The headers for a call made with the stored token.
   * @returns The `Authorization` header.
   */
  const bearer = () => ({ Authorization: `Bearer ${read() ?? ""}` });

  /**
   * Runs a request and turns any failure into an `ApiError`.
   * @param run - Makes the request.
   * @returns The response's data.
   */
  async function call<T>(
    run: () => Promise<{ data?: T; error?: unknown; response: Response }>,
  ): Promise<T> {
    let result;
    try {
      result = await run();
    } catch (err) {
      throw ApiError.network(err);
    }
    const { data, error, response } = result;
    if (!response.ok || error !== undefined) {
      throw ApiError.fromResponse(response.status, error, response.headers);
    }
    return data as T;
  }

  return {
    getToken: read,
    /**
     * Signs in as a web client and stores the new token.
     * @param username - The username.
     * @param password - The password.
     * @returns The user and whether they must change their password.
     */
    async signIn(username, password) {
      const result: LoginResult = await call(() =>
        client.POST("/v1/auth/login", { body: { username, password, client: "web" } }),
      );
      write(result.token);
      return result;
    },
    /**
     * Changes the password and stores the new token the API answers with, which replaces this
     * session's.
     * @param currentPassword - The password in use.
     * @param newPassword - The one to set.
     */
    async changePassword(currentPassword, newPassword) {
      const result = await call(() =>
        client.POST("/v1/auth/password", {
          headers: bearer(),
          body: { current_password: currentPassword, new_password: newPassword },
        }),
      );
      write(result.token);
    },
    /**
     * Forgets the token first, then asks the API to end the session. A failed request is ignored.
     */
    async signOut() {
      const token = read();
      write(null);
      if (!token) return;
      try {
        await client.POST("/v1/auth/logout", { headers: { Authorization: `Bearer ${token}` } });
      } catch {
        // Signed out here either way; the session expires on the server.
      }
    },
    clearToken: () => write(null),
  };
}

/**
 * `localStorage`, which some browser settings make throw on access.
 * @returns The storage, or undefined when it is blocked.
 */
function safeLocalStorage(): ApiAuthOptions["storage"] {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * This page's origin plus the path the app is served under (no trailing slash).
 * @returns For example `https://host/penny-pincher`.
 */
function appOrigin(): string {
  return window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
}
