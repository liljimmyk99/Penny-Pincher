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

export const entryKey = (e: Ref) => `${e.type}:${e.id}`;
const ref = (e: Ref): Ref => ({ type: e.type, id: e.id });

export function selectionCount(s: Selection): number {
  return s.kind === "rows" ? s.rows.size : s.count;
}

export function isSelected(s: Selection, e: Ref): boolean {
  return s.kind === "filter" || s.rows.has(entryKey(e));
}

export function toggleEntry(s: Selection, e: Ref): Selection {
  if (s.kind === "filter") return s;
  const rows = new Map(s.rows);
  if (rows.has(entryKey(e))) rows.delete(entryKey(e));
  else rows.set(entryKey(e), ref(e));
  return { kind: "rows", rows };
}

/** Selects every entry on the page, or unselects them when all are already selected. */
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

export function selectAllMatching(filter: SearchFilter, count: number, kinds: readonly Kind[]): Selection {
  return { kind: "filter", filter, count, kinds };
}

/** The `target` of a bulk edit request. */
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

/** The kinds of entry a selection holds. */
export function selectionKinds(s: Selection): Kind[] {
  return s.kind === "filter" ? [...s.kinds] : [...new Set([...s.rows.values()].map((r) => r.type))];
}

/** Expenses and income together: only Date and Note can change. */
export function isMixed(s: Selection): boolean {
  return selectionKinds(s).length > 1;
}
