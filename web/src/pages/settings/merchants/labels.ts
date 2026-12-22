import { formatCount } from "../../../lib/format";

/**
 * "1 entry", "1,234 entries".
 * @param n - How many.
 * @returns The count with its noun.
 */
export const entriesLabel = (n: number) => `${formatCount(n)} ${n === 1 ? "entry" : "entries"}`;

/**
 * "1 saved trend", "3 saved trends".
 * @param n - How many.
 * @returns The count with its noun.
 */
export const savedTrendsLabel = (n: number) => `${formatCount(n)} saved ${n === 1 ? "trend" : "trends"}`;

/**
 * Why a merchant can't be deleted, or null when it can.
 * @param m - The merchant's use counts; a missing one counts as 0.
 * @returns The sentence to show, or null.
 */
export function deleteBlockedReason(m: { entry_count?: number; template_item_count?: number }): string | null {
  const entries = m.entry_count ?? 0;
  const items = m.template_item_count ?? 0;
  if (entries + items === 0) return null;
  const uses = [
    entries > 0 ? entriesLabel(entries) : null,
    items > 0 ? `${formatCount(items)} template ${items === 1 ? "item" : "items"}` : null,
  ]
    .filter(Boolean)
    .join(" and ");
  return `Used by ${uses}, so it can't be deleted. Merge it into another merchant or rename it instead.`;
}
