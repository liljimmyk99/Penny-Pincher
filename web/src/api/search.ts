import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import { meQueryKey } from "./me";
import type { Schemas } from "./types";

export type SearchFilter = Schemas["SearchFilter"];
export type SearchSort = Schemas["SearchSort"];
/** The results' order; it is not part of the filter, so bulk edits never send it. */
export interface SearchOrder {
  sort: SearchSort;
  order: Schemas["SortOrder"];
}
export type SearchEntry = Schemas["SearchEntry"];
export type SearchResult = Schemas["SearchResult"];
export type BulkEditChanges = Schemas["BulkEditChanges"];
export type BulkEditTarget = Schemas["BulkEditTarget"];
export type BulkEditResult = Schemas["BulkEditResult"];
export type BulkEditHistory = Schemas["BulkEditHistory"];
export type BulkEditUndoResult = Schemas["BulkEditUndoResult"];

export const SEARCH_PAGE_SIZE = 50;
/**
 * Cache key for a search.
 * @param filter - The search text and filters.
 * @param order - The sort, when the results are sorted.
 * @returns The query key.
 */
export const searchQueryKey = (filter: SearchFilter, order?: SearchOrder) => ["/v1/search", filter, order] as const;
export const bulkEditsQueryKey = ["/v1/bulk-edits"] as const;

/**
 * The search, a page at a time (cursor). The list keeps showing the last result while a new filter loads.
 * @param filter - The search text and filters. `refunds_only: false` is the same as leaving it out.
 * @param order - The sort, applied by the server so it holds across pages.
 * @returns The infinite query, 50 results a page.
 */
export function useSearch(filter: SearchFilter, order?: SearchOrder) {
  const api = useApi();
  const refundsOnly = filter.refunds_only === true;
  return useInfiniteQuery({
    queryKey: searchQueryKey({ ...filter, refunds_only: refundsOnly || undefined }, order),
    initialPageParam: undefined as string | undefined,
    placeholderData: keepPreviousData,
    getNextPageParam: (last: SearchResult) => last.next_cursor ?? undefined,
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        api.GET("/v1/search", {
          params: {
            query: {
              ...filter,
              refunds_only: refundsOnly || undefined,
              ...order,
              limit: SEARCH_PAGE_SIZE,
              cursor: pageParam,
            },
          },
          signal,
        }),
      ),
  });
}

/**
 * How a typed merchant name compares with the stored ones, for "Did you mean".
 * @param name - The typed name; trimmed. Blank or over 100 characters fetches nothing.
 * @returns The match query: exact, similar or new.
 */
export function useSimilarMerchants(name: string) {
  const api = useApi();
  const query = name.trim();
  return useQuery<Schemas["ImportMerchantMatch"]>({
    queryKey: ["/v1/merchants/similar", query],
    queryFn: ({ signal }) => unwrap(api.GET("/v1/merchants/similar", { params: { query: { name: query } }, signal })),
    enabled: query.length > 0 && query.length <= 100,
    staleTime: 60_000,
  });
}

/**
 * The edit history (latest 50 batches, newest first).
 * @returns The history query.
 */
export function useBulkEdits() {
  const api = useApi();
  return useQuery<BulkEditHistory>({
    queryKey: bulkEditsQueryKey,
    queryFn: ({ signal }) => unwrap(api.GET("/v1/bulk-edits", { signal })),
  });
}

/**
 * What a bulk delete of the target would remove (a dry run, asked afresh each time). Off while the
 * delete runs, so the refetch after it doesn't empty the confirm it was confirmed in.
 * @param target - The entries: ids, or everything matching a filter.
 * @param enabled - False fetches nothing.
 * @returns The preview query, with counts and amounts by type. It is dropped from the cache when
 *   unused.
 */
export function useBulkDeletePreview(target: BulkEditTarget, enabled: boolean) {
  const api = useApi();
  return useQuery<BulkEditResult>({
    queryKey: ["/v1/bulk-edits/delete-preview", target],
    queryFn: ({ signal }) =>
      unwrap(api.POST("/v1/bulk-edits", { body: { target, delete: true, dry_run: true }, signal })),
    enabled,
    gcTime: 0,
  });
}

/**
 * Preview (dry run), apply, undo and redo. Applying, undoing and redoing change entries, so
 * everything except the signed-in user is refetched; a preview writes nothing.
 * @returns Four mutations. `preview` and `apply` take the target and the changes (`apply` also
 *   takes a delete); `undo` and `redo` take a batch's id.
 */
export function useBulkEditActions() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Puts the new edit history in the cache, then refetches everything except the signed-in user.
   * @param history - The history from the server's answer, when it has one.
   * @returns Resolves when the active queries have refetched.
   */
  const refresh = (history?: BulkEditHistory) => {
    if (history) qc.setQueryData(bulkEditsQueryKey, history);
    return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
  };
  type Edit = { target: BulkEditTarget; changes: BulkEditChanges };
  type Apply = Edit | { target: BulkEditTarget; delete: true };
  const preview = useMutation<BulkEditResult, Error, Edit>({
    mutationFn: (edit) => unwrap(api.POST("/v1/bulk-edits", { body: { ...edit, dry_run: true } })),
  });
  const apply = useMutation<BulkEditResult, Error, Apply>({
    mutationFn: (edit) => unwrap(api.POST("/v1/bulk-edits", { body: { ...edit, dry_run: false } })),
    onSuccess: (r) => refresh(r.history),
  });
  const undo = useMutation<BulkEditUndoResult, Error, string>({
    mutationFn: (id) => unwrap(api.POST("/v1/bulk-edits/{id}/undo", { params: { path: { id } } })),
    onSuccess: (r) => refresh(r.history),
  });
  const redo = useMutation<BulkEditUndoResult, Error, string>({
    mutationFn: (id) => unwrap(api.POST("/v1/bulk-edits/{id}/redo", { params: { path: { id } } })),
    onSuccess: (r) => refresh(r.history),
  });
  return { preview, apply, undo, redo };
}
