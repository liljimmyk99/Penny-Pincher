import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import { meQueryKey } from "./me";
import type { Schemas } from "./types";

/**
 * Categories and income sources: the lists, their per-year stats, and the
 * mutations behind the Categories & sources screen.
 */

export const categoriesQueryKey = ["categories"] as const;
/**
 * Cache key for the categories' stats.
 * @param year - The year the money columns cover.
 * @returns The query key.
 */
export const categoryStatsQueryKey = (year: number) => ["categories", "stats", year] as const;
export const incomeSourcesQueryKey = ["income-sources"] as const;
/**
 * Cache key for the income sources' stats.
 * @param year - The year the money columns cover.
 * @returns The query key.
 */
export const incomeSourceStatsQueryKey = (year: number) => ["income-sources", "stats", year] as const;

/**
 * The user's categories, in their own order.
 * @returns The categories query.
 */
export function useCategories() {
  const api = useApi();
  return useQuery<Schemas["Category"][]>({
    queryKey: categoriesQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/categories", { signal }))).items,
  });
}

/**
 * Entry count (all time) and spending (for `year`) per category, zero-filled.
 * @param year - The four-digit year.
 * @returns The stats query, one row per category.
 */
export function useCategoryStats(year: number) {
  const api = useApi();
  return useQuery<Schemas["CategoryStats"][]>({
    queryKey: categoryStatsQueryKey(year),
    queryFn: async ({ signal }) =>
      (await unwrap(api.GET("/v1/categories/stats", { params: { query: { year } }, signal }))).items,
  });
}

/**
 * The user's income sources, in their own order.
 * @returns The sources query.
 */
export function useIncomeSources() {
  const api = useApi();
  return useQuery<Schemas["IncomeSource"][]>({
    queryKey: incomeSourcesQueryKey,
    queryFn: async ({ signal }) => (await unwrap(api.GET("/v1/income-sources", { signal }))).items,
  });
}

/**
 * Entry count (all time) and income (for `year`) per source, zero-filled.
 * @param year - The four-digit year.
 * @returns The stats query, one row per source.
 */
export function useIncomeSourceStats(year: number) {
  const api = useApi();
  return useQuery<Schemas["IncomeSourceStats"][]>({
    queryKey: incomeSourceStatsQueryKey(year),
    queryFn: async ({ signal }) =>
      (await unwrap(api.GET("/v1/income-sources/stats", { params: { query: { year } }, signal }))).items,
  });
}

/**
 * Deleting a category moves expenses and template items to Other, so every
 * cached total may be stale. Refetch everything except the signed-in user.
 * @param qc - The query cache.
 * @returns Resolves when the active queries have refetched.
 */
export function invalidateData(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
}

/**
 * Add, rename, recolor, delete, restore and reorder categories. Each one refetches everything
 * except the signed-in user; a reorder shows at once and is put back if it fails.
 * @returns One mutation per action. `create` takes the name, `reorder` every id in the new order,
 *   and `restore` the id of a deleted category.
 */
export function useCategoryMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches what a category change can affect.
   * @returns Resolves when the active queries have refetched.
   */
  const onSuccess = () => invalidateData(qc);

  const create = useMutation({
    mutationFn: (name: string) => unwrap(api.POST("/v1/categories", { body: { name, is_saving: false } })),
    onSuccess,
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(api.PATCH("/v1/categories/{id}", { params: { path: { id } }, body: { name } })),
    onSuccess,
  });
  /** Sets a category's colour (`#RRGGBB`), or clears it with null. Allowed on "Other" too. */
  const recolor = useMutation({
    mutationFn: ({ id, color }: { id: string; color: string | null }) =>
      unwrap(api.PATCH("/v1/categories/{id}", { params: { path: { id } }, body: { color } })),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/categories/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  /** Undoes a delete within the API's window (`409 restore_expired` after it, `name_taken` if reused). */
  const restore = useMutation({
    mutationFn: (id: string) => unwrap(api.POST("/v1/categories/{id}/restore", { params: { path: { id } } })),
    onSuccess,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/categories/order", { body: { ids } })),
    // Show the new order at once; put the old one back if the server refuses.
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: categoriesQueryKey });
      const before = qc.getQueryData<Schemas["Category"][]>(categoriesQueryKey);
      if (before) qc.setQueryData(categoriesQueryKey, reorderBy(before, ids));
      return { before };
    },
    onError: (_err, _ids, ctx) => {
      if (ctx?.before) qc.setQueryData(categoriesQueryKey, ctx.before);
    },
    onSuccess: (data) => qc.setQueryData(categoriesQueryKey, data.items),
    onSettled: onSuccess,
  });
  return { create, rename, recolor, remove, restore, reorder };
}

/**
 * Add, rename, delete and reorder income sources. Each one refetches everything except the
 * signed-in user; a reorder shows at once and is put back if it fails.
 * @returns One mutation per action. `create` takes the name and `reorder` every id in the new
 *   order.
 */
export function useIncomeSourceMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches what an income source change can affect.
   * @returns Resolves when the active queries have refetched.
   */
  const onSuccess = () => invalidateData(qc);

  const create = useMutation({
    mutationFn: (name: string) => unwrap(api.POST("/v1/income-sources", { body: { name } })),
    onSuccess,
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(api.PATCH("/v1/income-sources/{id}", { params: { path: { id } }, body: { name } })),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/income-sources/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/income-sources/order", { body: { ids } })),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: incomeSourcesQueryKey });
      const before = qc.getQueryData<Schemas["IncomeSource"][]>(incomeSourcesQueryKey);
      if (before) qc.setQueryData(incomeSourcesQueryKey, reorderBy(before, ids));
      return { before };
    },
    onError: (_err, _ids, ctx) => {
      if (ctx?.before) qc.setQueryData(incomeSourcesQueryKey, ctx.before);
    },
    onSuccess: (data) => qc.setQueryData(incomeSourcesQueryKey, data.items),
    onSettled: onSuccess,
  });
  return { create, rename, remove, reorder };
}

/**
 * Puts cached items in the order of `ids`.
 * @param items - The items; not changed.
 * @param ids - The ids in the wanted order.
 * @returns A new array. An item whose id isn't listed is left out, and an unknown id is ignored.
 */
function reorderBy<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
}
