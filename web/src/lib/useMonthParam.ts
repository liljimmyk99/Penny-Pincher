import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { preferencesQueryKey, useApi, usePreferences, type Schemas } from "../api";
import { isMonth, monthOf, todayISO } from "./dates";

/** How long a month must stay open before it is saved as the last viewed one. */
const RECORD_AFTER_MS = 800;

/**
 * The month a month-based screen shows: `?month=YYYY-MM` in the address,
 * defaulting to the current month. Summary, Add entries and Transactions all
 * read it, so a link that carries `?month=` opens any of them on that month.
 * Changing it keeps the screen's other search params.
 *
 * `landing` (Summary, #256): without `?month=`, open the user's last viewed
 * month when their preference says so. Every screen that uses this saves the
 * month it shows as `last_viewed_month` (root §6.15, the API's PATCH note).
 * @param options - Whether this is the landing screen, which may open on the last viewed month.
 * @returns The month as `YYYY-MM`, and a setter that puts a new one in the address.
 */
export function useMonthParam({ landing = false }: { landing?: boolean } = {}): [string, (month: string) => void] {
  const [params, setParams] = useSearchParams();
  const prefs = usePreferences().data;
  const requested = params.get("month");
  const current = monthOf(todayISO());
  const last = loaded(prefs) && prefs.landing_month === "last_viewed" && isMonth(prefs.last_viewed_month) ? prefs.last_viewed_month : null;
  const month = isMonth(requested) ? requested : landing && last ? last : current;
  useRecordLastViewed(month, prefs);
  /**
   * Puts a month in the address and keeps the other search params.
   * @param next - `YYYY-MM`.
   */
  const setMonth = (next: string) =>
    setParams((p) => {
      p.set("month", next);
      return p;
    });
  return [month, setMonth];
}

/**
 * The preferences have loaded (a real `Preferences`, not a placeholder).
 * @param prefs - The query's data, if any.
 * @returns True when the fields can be read.
 */
function loaded(prefs: Schemas["Preferences"] | undefined): prefs is Schemas["Preferences"] {
  return typeof prefs?.landing_month === "string";
}

/**
 * Saves `month` as the last viewed one once it has been open a moment, and
 * only once the preferences are known (so the landing month isn't overwritten
 * by the current month before it is read) and when it differs. Best effort: a
 * failure is ignored, as nothing on screen depends on it.
 * Updates the cached preferences too; it invalidates nothing.
 * @param month - The month on screen, `YYYY-MM`.
 * @param prefs - The user's preferences, or undefined until they load.
 */
function useRecordLastViewed(month: string, prefs: Schemas["Preferences"] | undefined) {
  const api = useApi();
  const qc = useQueryClient();
  const ready = loaded(prefs);
  const saved = prefs?.last_viewed_month;
  useEffect(() => {
    if (!ready || saved === month) return;
    const timer = window.setTimeout(() => {
      qc.setQueryData<Schemas["Preferences"]>(preferencesQueryKey, (old) => (old ? { ...old, last_viewed_month: month } : old));
      api.PATCH("/v1/me/preferences", { body: { last_viewed_month: month } }).catch(() => {});
    }, RECORD_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [api, qc, ready, saved, month]);
}
