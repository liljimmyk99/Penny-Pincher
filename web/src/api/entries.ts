import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { unwrap, type ApiClient } from "./client";
import { useApi } from "./context";
import { meQueryKey } from "./me";
import type { Schemas } from "./types";

/**
 * Merchants, expenses and income entries: what the Add entries and Transactions screens read and write.
 * Cache key for a merchant search. Case doesn't matter to the API, so it doesn't here.
 * @param q - The search text, already trimmed.
 * @returns The query key.
 */

export const merchantSearchQueryKey = (q: string) => ["merchants", "search", q.toLowerCase()] as const;
/**
 * Cache key for one merchant's recent expenses.
 * @param merchantId - The merchant's id.
 * @returns The query key.
 */
export const merchantExpensesQueryKey = (merchantId: string) => ["expenses", "merchant", merchantId] as const;
/**
 * Cache key for a month's income entries.
 * @param month - `YYYY-MM`.
 * @returns The query key.
 */
export const monthIncomeQueryKey = (month: string) => ["income-entries", "month", month] as const;
/**
 * Cache key for a month's expenses and refunds.
 * @param month - `YYYY-MM`.
 * @returns The query key.
 */
export const monthExpensesQueryKey = (month: string) => ["expenses", "month", month] as const;
/**
 * Cache key for a single expense.
 * @param id - The expense's id.
 * @returns The query key.
 */
export const expenseQueryKey = (id: string) => ["expenses", "one", id] as const;
/**
 * Cache key for the expenses in a date range.
 * @param from - First date, `YYYY-MM-DD`, inclusive.
 * @param to - Last date, `YYYY-MM-DD`, inclusive.
 * @returns The query key.
 */
export const expensesBetweenQueryKey = (from: string, to: string) => ["expenses", "between", from, to] as const;

const SUGGESTIONS = 8;
/** How many of a merchant's past expenses a refund can be linked to. */
const REFUND_CANDIDATES = 25;

/**
 * Prefix search over the user's merchants. Disabled for an empty query.
 * @param q - What the user typed; trimmed before searching.
 * @returns The search query, holding at most 8 merchants by name, with entry counts and usual
 *   category.
 */
export function useMerchantSearch(q: string) {
  const api = useApi();
  const query = q.trim();
  return useQuery<Schemas["Merchant"][]>({
    queryKey: merchantSearchQueryKey(query),
    queryFn: ({ signal }) => searchMerchants(api, query, signal),
    enabled: query.length > 0,
    staleTime: 60_000,
  });
}

/**
 * Fetches the merchants whose name starts with `q`, by name, at most 8.
 * @param api - The API client.
 * @param q - The trimmed search text; not empty.
 * @param signal - Cancels the request.
 * @returns The merchants, with entry counts and usual category.
 */
async function searchMerchants(api: ApiClient, q: string, signal?: AbortSignal) {
  const page = await unwrap(api.GET("/v1/merchants", { params: { query: { q, limit: SUGGESTIONS, include_counts: true } }, signal }));
  return page.items;
}

/**
 * Whether two merchant names are the same merchant: trimmed, case-insensitive (as the API matches them).
 * @param a - One name.
 * @param b - The other name.
 * @returns True when they match.
 */
export function sameMerchantName(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * The merchant in `list` with exactly this name (trimmed, case-insensitive), if any.
 * @param list - The merchants to look in.
 * @param name - The name to find; blank never matches.
 * @returns The merchant, or null.
 */
export function exactMerchant(list: readonly Schemas["Merchant"][], name: string) {
  if (!name.trim()) return null;
  return list.find((m) => sameMerchantName(m.name, name)) ?? null;
}

/**
 * The existing merchant with exactly this name (case-insensitive), if any.
 * Uses the cached search when it is less than a minute old. Throws `ApiError` when the search
 * fails.
 * @param qc - The query cache to read and fill.
 * @param api - The API client.
 * @param name - The name to find, as typed.
 * @returns The merchant, or null when it is blank or not stored.
 */
export async function findMerchant(qc: QueryClient, api: ApiClient, name: string) {
  const q = name.trim();
  if (!q) return null;
  const items = await qc.fetchQuery({
    queryKey: merchantSearchQueryKey(q),
    queryFn: ({ signal }) => searchMerchants(api, q, signal),
    staleTime: 60_000,
  });
  return exactMerchant(items, q);
}

/**
 * A merchant's most recent expenses (not refunds), newest first.
 * @param merchantId - The merchant, or null to fetch nothing.
 * @returns The expenses query, holding at most 25.
 */
export function useMerchantExpenses(merchantId: string | null) {
  const api = useApi();
  return useQuery<Schemas["Expense"][]>({
    queryKey: merchantExpensesQueryKey(merchantId ?? ""),
    queryFn: ({ signal }) => fetchMerchantExpenses(api, merchantId!, signal),
    enabled: merchantId !== null,
  });
}

/**
 * Fetches a merchant's most recent expenses, without refunds, at most 25.
 * @param api - The API client.
 * @param merchantId - The merchant's id.
 * @param signal - Cancels the request.
 * @returns The expenses, newest first.
 */
async function fetchMerchantExpenses(api: ApiClient, merchantId: string, signal?: AbortSignal) {
  const page = await unwrap(
    api.GET("/v1/expenses", {
      params: { query: { merchant_id: merchantId, type: "expense", limit: REFUND_CANDIDATES } },
      signal,
    }),
  );
  return page.items;
}

/** The API's largest page; a month rarely needs a second one. */
const PAGE = 1000;

/**
 * Follows `next_cursor` until the last page and returns every item.
 * @param page - Fetches one page. It gets the cursor, or undefined for the first page.
 * @returns The items of every page, in order.
 */
async function fetchAll<T>(page: (cursor?: string) => Promise<{ items: T[]; next_cursor?: string | null }>) {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const next = await page(cursor);
    items.push(...next.items);
    cursor = next.next_cursor ?? undefined;
  } while (cursor);
  return items;
}

/**
 * Every expense and refund of a merchant, newest first (Settings › Merchants, #420).
 * @param merchantId - The merchant's id.
 * @returns The expenses query, holding every page.
 */
export function useMerchantEntries(merchantId: string) {
  const api = useApi();
  return useQuery<Schemas["Expense"][]>({
    queryKey: ["expenses", "merchant-all", merchantId],
    queryFn: ({ signal }) =>
      fetchAll((cursor) =>
        unwrap(api.GET("/v1/expenses", { params: { query: { merchant_id: merchantId, limit: PAGE, cursor } }, signal })),
      ),
  });
}

/**
 * Every merchant, by name (to show a saved trend's merchant).
 * @returns The merchants query, holding the whole list.
 */
export function useAllMerchants() {
  const api = useApi();
  return useQuery<Schemas["Merchant"][]>({
    queryKey: ["merchants", "all"],
    queryFn: ({ signal }) =>
      fetchAll((cursor) => unwrap(api.GET("/v1/merchants", { params: { query: { limit: PAGE, cursor } }, signal }))),
    staleTime: 60_000,
  });
}

/**
 * The query for a month's income entries, for `useQuery` or `fetchQuery`.
 * @param api - The API client.
 * @param month - `YYYY-MM`.
 * @returns The query's key and function; it fetches every page.
 */
export const monthIncomeQuery = (api: ApiClient, month: string) => ({
  queryKey: monthIncomeQueryKey(month),
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll<Schemas["IncomeEntry"]>((cursor) =>
      unwrap(api.GET("/v1/income-entries", { params: { query: { month, limit: PAGE, cursor } }, signal })),
    ),
});

/**
 * Every income entry in a month, newest first.
 * @param month - `YYYY-MM`.
 * @returns The income query.
 */
export function useMonthIncome(month: string) {
  return useQuery(monthIncomeQuery(useApi(), month));
}

/**
 * The query for a month's expenses and refunds, for `useQuery` or `fetchQuery`.
 * @param api - The API client.
 * @param month - `YYYY-MM`.
 * @returns The query's key and function; it fetches every page.
 */
export const monthExpensesQuery = (api: ApiClient, month: string) => ({
  queryKey: monthExpensesQueryKey(month),
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAll<Schemas["Expense"]>((cursor) =>
      unwrap(api.GET("/v1/expenses", { params: { query: { month, limit: PAGE, cursor } }, signal })),
    ),
});

/**
 * Every expense and refund in a month, newest first.
 * @param month - `YYYY-MM`.
 * @returns The expenses query.
 */
export function useMonthExpenses(month: string) {
  return useQuery(monthExpensesQuery(useApi(), month));
}

/**
 * Single expenses by id, for refunds whose original is in another month.
 * Returns the ones loaded so far; a failed lookup just stays missing.
 * @param ids - The expense ids to look up, one request each.
 * @returns The expenses found, by id.
 */
export function useExpensesById(ids: string[]) {
  const api = useApi();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: expenseQueryKey(id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        unwrap(api.GET("/v1/expenses/{id}", { params: { path: { id } }, signal })),
      staleTime: 60_000,
    })),
    combine: (results) => {
      const found = new Map<string, Schemas["Expense"]>();
      for (const r of results) if (r.data) found.set(r.data.id, r.data);
      return found;
    },
  });
}

/**
 * Every expense (not refunds) dated from `from` to `to` inclusive, newest first.
 * @param from - First date, `YYYY-MM-DD`.
 * @param to - Last date, `YYYY-MM-DD`.
 * @returns The expenses query.
 */
export function useExpensesBetween(from: string, to: string) {
  const api = useApi();
  return useQuery<Schemas["Expense"][]>({
    queryKey: expensesBetweenQueryKey(from, to),
    queryFn: ({ signal }) =>
      fetchAll((cursor) =>
        unwrap(
          api.GET("/v1/expenses", { params: { query: { from, to, type: "expense", limit: PAGE, cursor } }, signal }),
        ),
      ),
  });
}

/**
 * New, edited or deleted entries change every total, so refetch everything except the signed-in user.
 * @param qc - The query cache.
 * @returns Resolves when the active queries have refetched.
 */
function invalidateData(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== meQueryKey[0] });
}

/**
 * Adds, edits and deletes expenses, refunds and income entries. Each one refetches everything
 * except the signed-in user on success.
 * @returns One mutation per action. `createExpenses` saves a whole batch; the update ones send only
 *   the changed fields.
 */
export function useEntryMutations() {
  const api = useApi();
  const qc = useQueryClient();
  /**
   * Refetches what an entry change can affect.
   * @returns Resolves when the active queries have refetched.
   */
  const onSuccess = () => invalidateData(qc);

  const createExpenses = useMutation({
    mutationFn: async (items: Schemas["ExpenseCreate"][]) =>
      (await unwrap(api.POST("/v1/expenses/batch", { body: { items } }))).items,
    onSuccess,
  });
  const createIncome = useMutation({
    mutationFn: (body: Schemas["IncomeEntryCreate"]) => unwrap(api.POST("/v1/income-entries", { body })),
    onSuccess,
  });
  const updateExpense = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schemas["ExpenseUpdate"] }) =>
      unwrap(api.PATCH("/v1/expenses/{id}", { params: { path: { id } }, body })),
    onSuccess,
  });
  const deleteExpense = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/expenses/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  const updateIncome = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Schemas["IncomeEntryUpdate"] }) =>
      unwrap(api.PATCH("/v1/income-entries/{id}", { params: { path: { id } }, body })),
    onSuccess,
  });
  const deleteIncome = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/income-entries/{id}", { params: { path: { id } } })),
    onSuccess,
  });
  return { createExpenses, createIncome, updateExpense, deleteExpense, updateIncome, deleteIncome };
}
