import { useQuery } from "@tanstack/react-query";
import { unwrap } from "./client";
import { useApi } from "./context";
import type { Schemas } from "./types";

/**
 * Server-computed summaries (root AGENTS.md §6.10).
 * Cache key for a month's summary.
 * @param month - `YYYY-MM`.
 * @returns The query key.
 */

export const monthlySummaryQueryKey = (month: string) => ["summaries", "monthly", month] as const;

/**
 * One month's income per source, spending per category and left over, zero-filled.
 * @param month - `YYYY-MM`.
 * @returns The summary query. Amounts are integer cents.
 */
export function useMonthlySummary(month: string) {
  const api = useApi();
  return useQuery<Schemas["MonthlySummary"]>({
    queryKey: monthlySummaryQueryKey(month),
    queryFn: ({ signal }) =>
      unwrap(api.GET("/v1/summaries/monthly/{month}", { params: { path: { month } }, signal })),
  });
}

/**
 * Cache key for a year's summary.
 * @param year - The four-digit year.
 * @returns The query key.
 */
export const yearlySummaryQueryKey = (year: number) => ["summaries", "yearly", year] as const;

/**
 * One year's twelve months, category totals and averages, zero-filled.
 * @param year - The four-digit year.
 * @returns The summary query. Amounts are integer cents.
 */
export function useYearlySummary(year: number) {
  const api = useApi();
  return useQuery<Schemas["YearlySummary"]>({
    queryKey: yearlySummaryQueryKey(year),
    queryFn: ({ signal }) =>
      unwrap(api.GET("/v1/summaries/yearly/{year}", { params: { path: { year } }, signal })),
  });
}
