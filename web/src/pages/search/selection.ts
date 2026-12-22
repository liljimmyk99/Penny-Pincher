import type { BulkEditTarget, SearchEntry, SearchFilter } from "../../api";

type Kind = SearchEntry["type"];
export interface Ref {
  type: Kind;
  id: string;
}

/**
 * What the user picked in the results: explicit entries (kept across pages), or every entry
 * the search matches ("Select all N matching"; `kinds` is what the filter can match, so
 * the edit dialog knows whether the selection is mixed).
 */
export type Selection =
  | { kind: "rows"; rows: ReadonlyMap<string, Ref> }
  | { kind: "filter"; filter: SearchFilter; count: number; kinds: readonly Kind[] };

export const EMPTY_SELECTION: Selection = { kind: "rows", rows: new Map() };

/**
 * An entry's key, unique across expenses and income.
 * @param e - The entry.
 * @returns For example "expense:12".
 */
export const entryKey = (e: Ref) => `${e.type}:${e.id}`;
/**
 * The part of an entry that identifies it.
 * @param e - The entry.
 * @returns Its type and id only.
 */
const ref = (e: Ref): Ref => ({ type: e.type, id: e.id });

/**
 * How many entries are selected.
 * @param s - The selection.
 * @returns The number of entries; for a filter selection, the count when it was made.
 */
export function selectionCount(s: Selection): number {
  return s.kind === "rows" ? s.rows.size : s.count;
}

/**
 * Whether an entry shows as selected. With a filter selection every listed entry does.
 * @param s - The selection.
 * @param e - The entry.
 * @returns True when it is.
 */
export function isSelected(s: Selection, e: Ref): boolean {
  return s.kind === "filter" || s.rows.has(entryKey(e));
}

/**
 * Selects or unselects one entry.
 * @param s - The selection.
 * @param e - The entry.
 * @returns A new selection, or the same one when it is a filter selection.
 */
export function toggleEntry(s: Selection, e: Ref): Selection {
  if (s.kind === "filter") return s;
  const rows = new Map(s.rows);
  if (rows.has(entryKey(e))) rows.delete(entryKey(e));
  else rows.set(entryKey(e), ref(e));
  return { kind: "rows", rows };
}

/**
 * Selects every entry on the page, or unselects them when all are already selected.
 * @param s - The selection.
 * @param page - The entries loaded on the page.
 * @returns A new selection, or the same one when it is a filter selection. Entries not on the page
 *   stay selected.
 */
export function togglePage(s: Selection, page: readonly Ref[]): Selection {
  if (s.kind === "filter") return s;
  const rows = new Map(s.rows);
  const all = page.length > 0 && page.every((e) => rows.has(entryKey(e)));
  for (const e of page) {
    if (all) rows.delete(entryKey(e));
    else rows.set(entryKey(e), ref(e));
  }
  return { kind: "rows", rows };
}

/**
 * Selects every entry that matches a search, loaded or not.
 * @param filter - The filter, resolved by the server when the edit runs.
 * @param count - How many entries match now, for display.
 * @param kinds - The kinds of entry it matches.
 * @returns The selection.
 */
export function selectAllMatching(filter: SearchFilter, count: number, kinds: readonly Kind[]): Selection {
  return { kind: "filter", filter, count, kinds };
}

/**
 * The `target` of a bulk edit request.
 * @param s - The selection.
 * @returns The filter, or the ids split into expenses and income.
 */
export function toTarget(s: Selection): BulkEditTarget {
  if (s.kind === "filter") return { filter: s.filter };
  const refs = [...s.rows.values()];
  const expense_ids = refs.filter((r) => r.type === "expense").map((r) => r.id);
  const income_ids = refs.filter((r) => r.type === "income").map((r) => r.id);
  return {
    ...(expense_ids.length > 0 && { expense_ids }),
    ...(income_ids.length > 0 && { income_ids }),
  };
}

/**
 * The kinds of entry a selection holds.
 * @param s - The selection.
 * @returns Each kind once; none when nothing is selected.
 */
export function selectionKinds(s: Selection): Kind[] {
  return s.kind === "filter" ? [...s.kinds] : [...new Set([...s.rows.values()].map((r) => r.type))];
}

/**
 * Expenses and income together: only Date and Note can change.
 * @param s - The selection.
 * @returns True when it holds both kinds.
 */
export function isMixed(s: Selection): boolean {
  return selectionKinds(s).length > 1;
}
