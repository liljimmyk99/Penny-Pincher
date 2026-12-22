import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import type { Schemas } from "./types";

/** Saved trends and the custom trend series behind them (root AGENTS.md §6.11). */

export const savedTrendsQueryKey = ["saved-trends"] as const;

/** The period a trend is charted over (`YYYY-MM-DD` bounds, grouped by month). */
export interface TrendRange {
  from: string;
  to: string;
}

type Definition = Pick<Schemas["SavedTrend"], "match_type" | "merchant_id" | "category_id" | "match_text" | "split_by_category">;

/**
 * The filter the API wants for a saved trend: its matching field, its narrowing category and the split.
 * @param t - The trend's definition.
 * @returns The query parameters, or null when the matched merchant, category or text is missing. A
 *   category trend is never narrowed or split.
 */
function filterOf(t: Definition) {
  const narrow = t.category_id ? { category_id: t.category_id } : {};
  const split = t.split_by_category ? { split_by: "category" as const } : {};
  if (t.match_type === "merchant" && t.merchant_id) return { merchant_id: t.merchant_id, ...narrow, ...split };
  if (t.match_type === "category" && t.category_id) return { category_id: t.category_id };
  if (t.match_type === "note" && t.match_text) return { text: t.match_text, ...narrow, ...split };
  return null;
}

/**
 * Cache key for a trend's series. Trends with the same filter and range share it, whatever their
 * names.
 * @param t - The trend's definition.
 * @param range - The period charted.
 * @returns The query key.
 */
export const customTrendQueryKey = (t: Definition, range: TrendRange) =>
  ["trends", "custom", filterOf(t), range.from, range.to] as const;

/**
 * The user's saved trends.
 * @returns The trends query.
 */
export function useSavedTrends() {
  const api = useApi();
  return useQuery<Schemas["SavedTrend"][]>({
    queryKey: savedTrendsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/saved-trends", { signal }))).items,
  });
}

/**
 * Both measures per month over `range`, zero-filled (and per category for a split trend).
 * @param trend - The trend's definition. One without a usable filter fetches nothing.
 * @param range - The period, both dates inclusive.
 * @returns The series query, with the latest matching purchase date.
 */
export function useCustomTrend(trend: Definition, range: TrendRange) {
  const api = useApi();
  const filter = filterOf(trend);
  return useQuery<Schemas["CustomTrend"]>({
    queryKey: customTrendQueryKey(trend, range),
    enabled: filter !== null,
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/v1/trends/custom", {
          params: { query: { ...filter, from: range.from, to: range.to, group_by: "month" } },
          signal,
        }),
      ),
  });
}

/**
 * Create, edit and delete saved trends. Each one refetches the saved trends on success; no entry
 * changes.
 * @returns One mutation per action. `create` takes the definition, `update` the id and the changed
 *   fields, `remove` the id.
 */
export function useSavedTrendMutations() {
  const api = useApi();
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (body: Schemas["SavedTrendCreate"]) => unwrap(api.POST("/v1/saved-trends", { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedTrendsQueryKey }),
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schemas["SavedTrendUpdate"] }) =>
      unwrap(api.PATCH("/v1/saved-trends/{id}", { params: { path: { id } }, body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedTrendsQueryKey }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/saved-trends/{id}", { params: { path: { id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedTrendsQueryKey }),
  });
  return { create, update, remove };
}

/**
 * Cache key for the By category view's money figures.
 * @param year - The year shown.
 * @returns The query key.
 */
export const categoryTrendsQueryKey = (year: number, labelId?: string) => ["trends", "by-category", year, labelId ?? null] as const;

/**
 * Twelve monthly totals for `year` and `year - 1`, per category and all spending.
 * @param year - The four-digit year.
 * @param labelId - Count only this label's expenses, when given.
 * @returns The trends query. Amounts are integer cents, January first.
 */
export function useCategoryTrends(year: number, labelId?: string) {
  const api = useApi();
  return useQuery<Schemas["CategoryTrends"]>({
    queryKey: categoryTrendsQueryKey(year, labelId),
    queryFn: ({ signal }) => unwrap(api.GET("/v1/trends/by-category", { params: { query: { year, label_id: labelId } }, signal })),
  });
}

/**
 * Count measure for By category. `/v1/trends/custom` needs a filter, so every category is
 * one call (both years in one range) and All spending is their sum. The result has the shape
 * of `CategoryTrends`; its `*_cents` arrays hold counts of expenses.
 * @param year - The year shown; the year before is fetched with it.
 * @param categories - The categories to count, or undefined until they load.
 * @param enabled - False fetches nothing and returns no data.
 * @returns The counts once every category has loaded, whether any is still loading, the first
 *   error, and a refetch of them all.
 */
export function useCategoryCounts(year: number, categories: Schemas["CategoryTrendSeries"][] | undefined, enabled: boolean) {
  const api = useApi();
  const results = useQueries({
    queries: (categories ?? []).map((c) => ({
      queryKey: ["trends", "by-category-count", year, c.category_id] as const,
      enabled,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        unwrap(
          api.GET("/v1/trends/custom", {
            params: { query: { category_id: c.category_id as string, from: `${year - 1}-01-01`, to: `${year}-12-31`, group_by: "month" } },
            signal,
          }),
        ),
    })),
  });
  const isPending = enabled && results.some((r) => r.isPending);
  const error = results.find((r) => r.isError)?.error ?? null;
  let data: Schemas["CategoryTrends"] | undefined;
  if (enabled && categories && !isPending && !error) {
    const rows = categories.map((c, i) => {
      const counts = results[i].data!.buckets.map((b) => b.count);
      return { ...c, last_year_cents: counts.slice(0, 12), this_year_cents: counts.slice(12, 24) };
    });
    /**
     * Adds up every category, month by month.
     * @param key - Which year's figures to add.
     * @returns Twelve counts, January first.
     */
    const total = (key: "this_year_cents" | "last_year_cents") => Array.from({ length: 12 }, (_, m) => rows.reduce((a, r) => a + r[key][m], 0));
    data = {
      year,
      all_spending: { category_id: null, name: "All spending", color: null, is_saving: false, this_year_cents: total("this_year_cents"), last_year_cents: total("last_year_cents") },
      categories: rows,
    };
  }
  return { data, isPending, error, refetch: () => results.forEach((r) => void r.refetch()) };
}
