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

/** The filter the API wants for a saved trend: its matching field, its narrowing category and the split. */
function filterOf(t: Definition) {
  const narrow = t.category_id ? { category_id: t.category_id } : {};
  const split = t.split_by_category ? { split_by: "category" as const } : {};
  if (t.match_type === "merchant" && t.merchant_id) return { merchant_id: t.merchant_id, ...narrow, ...split };
  if (t.match_type === "category" && t.category_id) return { category_id: t.category_id };
  if (t.match_type === "note" && t.match_text) return { text: t.match_text, ...narrow, ...split };
  return null;
}

export const customTrendQueryKey = (t: Definition, range: TrendRange) =>
  ["trends", "custom", filterOf(t), range.from, range.to] as const;

export function useSavedTrends() {
  const api = useApi();
  return useQuery<Schemas["SavedTrend"][]>({
    queryKey: savedTrendsQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/saved-trends", { signal }))).items,
  });
}

/** Both measures per month over `range`, zero-filled (and per category for a split trend). */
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

export const categoryTrendsQueryKey = (year: number) => ["trends", "by-category", year] as const;

/** Twelve monthly totals for `year` and `year - 1`, per category and all spending. */
export function useCategoryTrends(year: number) {
  const api = useApi();
  return useQuery<Schemas["CategoryTrends"]>({
    queryKey: categoryTrendsQueryKey(year),
    queryFn: ({ signal }) => unwrap(api.GET("/v1/trends/by-category", { params: { query: { year } }, signal })),
  });
}

/**
 * Count measure for By category. `/v1/trends/custom` needs a filter, so every category is
 * one call (both years in one range) and All spending is their sum. The result has the shape
 * of `CategoryTrends`; its `*_cents` arrays hold counts of expenses.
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
    const total = (key: "this_year_cents" | "last_year_cents") => Array.from({ length: 12 }, (_, m) => rows.reduce((a, r) => a + r[key][m], 0));
    data = {
      year,
      all_spending: { category_id: null, name: "All spending", color: null, is_saving: false, this_year_cents: total("this_year_cents"), last_year_cents: total("last_year_cents") },
      categories: rows,
    };
  }
  return { data, isPending, error, refetch: () => results.forEach((r) => void r.refetch()) };
}
