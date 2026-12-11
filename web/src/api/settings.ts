import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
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
};

/** `PATCH /v1/me`: display name and email. The cached user is replaced with the answer. */
export function useUpdateMe() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas["MeUpdate"]) => unwrap(api.PATCH("/v1/me", { body })),
    onSuccess: (me) => qc.setQueryData(meQueryKey, me),
  });
}

export function useSessions() {
  const api = useApi();
  return useQuery<Schemas["Session"][]>({
    queryKey: sessionsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/sessions", { signal }))).items,
  });
}

/** Sign out one session, or (`"others"`) every session but this one. */
export function useRevokeSessions() {
  const api = useApi();
  const qc = useQueryClient();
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

export function usePreferences() {
  const api = useApi();
  return useQuery<Schemas["Preferences"]>({
    queryKey: preferencesQueryKey,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/me/preferences", { signal })),
    staleTime: Infinity,
  });
}

/** `PATCH /v1/me/preferences` with only the changed fields; the answer (every preference) is cached. */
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
