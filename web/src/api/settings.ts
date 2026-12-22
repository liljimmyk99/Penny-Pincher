import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import { invalidateAllData } from "./imports";
import { meQueryKey } from "./me";
import type { Schemas } from "./types";

/** Settings (root AGENTS.md §6.15): profile, sessions, preferences and the server's health. */

export const sessionsQueryKey = ["sessions"] as const;
export const preferencesQueryKey = ["preferences"] as const;
export const healthQueryKey = ["healthz"] as const;

/** The defaults the API documents on `Preferences`, used until the real ones load. */
export const DEFAULT_PREFERENCES: Schemas["Preferences"] = {
  currency_symbol: "$",
  number_format: "comma_dot",
  date_format: "mdy",
  week_start: "sunday",
  landing_month: "current",
  last_viewed_month: null,
  income_view: "net",
  nav_collapsed: false,
  open_on: "summary",
  show_cents: true,
  compare_last_month: true,
  show_unconfirmed: true,
};

/**
 * `PATCH /v1/me`: display name and email. The cached user is replaced with the answer.
 * @returns The mutation; its input is the changed fields.
 */
export function useUpdateMe() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas["MeUpdate"]) => unwrap(api.PATCH("/v1/me", { body })),
    onSuccess: (me) => qc.setQueryData(meQueryKey, me),
  });
}

/**
 * Where the user is signed in: one row per session, this one marked.
 * @returns The sessions query.
 */
export function useSessions() {
  const api = useApi();
  return useQuery<Schemas["Session"][]>({
    queryKey: sessionsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/sessions", { signal }))).items,
  });
}

/**
 * Sign out one session, or (`"others"`) every session but this one.
 * Both refetch the sessions list.
 * @returns Two mutations: `one` takes a session's id, `others` takes nothing.
 */
export function useRevokeSessions() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches the sessions list.
   * @returns Resolves when the list has refetched.
   */
  const onSuccess = () => qc.invalidateQueries({ queryKey: sessionsQueryKey });
  const one = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/sessions/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  const others = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/sessions", { params: { query: { others: true } } })),
    onSuccess,
  });
  return { one, others };
}

/**
 * The user's preferences. They are never stale on their own: `useUpdatePreferences` writes the new
 * ones to the cache.
 * @returns The preferences query.
 */
export function usePreferences() {
  const api = useApi();
  return useQuery<Schemas["Preferences"]>({
    queryKey: preferencesQueryKey,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/me/preferences", { signal })),
    staleTime: Infinity,
  });
}

/**
 * `PATCH /v1/me/preferences` with only the changed fields; the answer (every preference) is cached.
 * @returns The mutation; its input is the changed fields.
 */
export function useUpdatePreferences() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas["PreferencesUpdate"]) => unwrap(api.PATCH("/v1/me/preferences", { body })),
    onSuccess: (prefs) => qc.setQueryData(preferencesQueryKey, prefs),
  });
}

/**
 * `GET /healthz` (no auth). A `503` still carries the body (`status: degraded`),
 * so it counts as reachable; only a failed request is "Unreachable".
 * @returns The health query. It isn't retried, so an unreachable server shows at once.
 */
export function useHealth() {
  const api = useApi();
  return useQuery<Schemas["Health"]>({
    queryKey: healthQueryKey,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/healthz", { signal });
      const body = data ?? (error as Schemas["Health"] | undefined);
      if (!body || typeof body !== "object" || !("version" in body)) {
        throw new Error(`healthz answered ${response.status}`);
      }
      return body;
    },
  });
}

/**
 * Settings › Merchants: every merchant matching `q` (contains, case-insensitive), with entry counts.
 * This is that list's cache key.
 * @param q - The search text; trimmed and lowercased, as the API ignores case.
 * @returns The query key.
 */
export const merchantListQueryKey = (q: string) => ["merchants", "list", q.trim().toLowerCase()] as const;

const MERCHANT_PAGE = 1000;

/**
 * Every merchant whose name contains `q`, with entry counts, fetched page by page. The old list
 * stays while a new search loads.
 * @param q - The search text; blank lists every merchant.
 * @returns The merchants query, holding the whole list.
 */
export function useMerchantList(q: string) {
  const api = useApi();
  const query = q.trim();
  return useQuery<Schemas["Merchant"][]>({
    queryKey: merchantListQueryKey(query),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const all: Schemas["Merchant"][] = [];
      let cursor: string | undefined;
      do {
        const page = await unwrap(
          api.GET("/v1/merchants", {
            params: {
              query: { q: query || undefined, match: "contains", include_counts: true, limit: MERCHANT_PAGE, cursor },
            },
            signal,
          }),
        );
        all.push(...page.items);
        cursor = page.next_cursor ?? undefined;
      } while (cursor);
      return all;
    },
  });
}

/** Settings › Merchants: pairs that look like the same merchant (#352). Under "merchants", so changes refetch it. */
export const merchantSuggestionsQueryKey = ["merchants", "suggestions"] as const;

/**
 * Pairs of stored merchants that look like the same one, without the dismissed pairs.
 * @returns The suggestions query.
 */
export function useMerchantSuggestions() {
  const api = useApi();
  return useQuery<Schemas["MerchantSuggestion"][]>({
    queryKey: merchantSuggestionsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/merchants/suggestions", { signal }))).items,
  });
}

/**
 * Renaming, merging or deleting merchants changes what Transactions, Trends, saved
 * trends and autocomplete show, so every cached list is refetched.
 * Dismissing a suggestion changes only the suggestions, so only those are refetched.
 * @returns One mutation per action. `merge` takes the merchants and the kept name, `undoMerge` the
 *   merge's id, `dismiss` the pair's two ids.
 */
export function useMerchantMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches everything except the signed-in user.
   * @returns Resolves when the active queries have refetched.
   */
  const onSuccess = () => invalidateAllData(qc);
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(api.PATCH("/v1/merchants/{id}", { params: { path: { id } }, body: { name } })),
    onSuccess,
  });
  const merge = useMutation({
    mutationFn: (body: Schemas["MerchantMerge"]) => unwrap(api.POST("/v1/merchants/merge", { body })),
    onSuccess,
  });
  /** Undoes a merge within the API's window (`409 not_latest_batch`, `restore_expired` or `name_taken`). */
  const undoMerge = useMutation({
    mutationFn: (id: string) => unwrap(api.POST("/v1/merchants/merges/{id}/undo", { params: { path: { id } } })),
    onSuccess,
  });
  // 409 merchant_in_use when entries or template items use it; saved trends that match it go too.
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/merchants/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  const dismiss = useMutation({
    mutationFn: (merchant_ids: string[]) =>
      unwrap(api.POST("/v1/merchants/suggestions/dismiss", { body: { merchant_ids } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: merchantSuggestionsQueryKey }),
  });
  return { rename, merge, undoMerge, remove, dismiss };
}

/**
 * `DELETE /v1/me/data` with the typed `DELETE`: removes every entry, template,
 * merchant and import; categories, sources, settings and the login stay.
 * Refetches everything except the signed-in user on success.
 * @returns The mutation; its input is the text the user typed, and it resolves to how much was
 *   deleted.
 */
export function useDeleteAllData() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (confirm: string) => unwrap(api.DELETE("/v1/me/data", { body: { confirm } })),
    onSuccess: () => invalidateAllData(qc),
  });
}
