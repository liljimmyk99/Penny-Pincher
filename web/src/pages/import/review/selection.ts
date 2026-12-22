import type { ImportReviewRow, ImportRowFilter, ImportRowTarget, Schemas } from "../../../api";

type Ref = Schemas["ImportRowRef"];
type Sheet = Schemas["ImportSheet"];

/**
 * What the user has picked in the review list: explicit rows (kept across pages),
 * or every row matching a filter ("Select all N rows matching these filters").
 */
export type Selection =
  | { kind: "rows"; rows: ReadonlyMap<string, Ref> }
  | { kind: "filter"; filter: ImportRowFilter; count: number };

export const EMPTY_SELECTION: Selection = { kind: "rows", rows: new Map() };

/**
 * A row's key, unique across both sheets.
 * @param r - The row.
 * @returns For example "expenses:12".
 */
export const rowKey = (r: Ref | ImportReviewRow) => `${r.sheet}:${r.row_number}`;
/**
 * The part of a row that identifies it to the API.
 * @param r - The row.
 * @returns Its sheet and row number.
 */
const ref = (r: Ref | ImportReviewRow): Ref => ({ sheet: r.sheet, row_number: r.row_number });

/**
 * How many rows are selected.
 * @param s - The selection.
 * @returns The number of rows; for a filter selection, the count when it was made.
 */
export function selectionCount(s: Selection): number {
  return s.kind === "rows" ? s.rows.size : s.count;
}

/**
 * Whether a row shows as selected. With a filter selection every listed row does.
 * @param s - The selection.
 * @param r - The row.
 * @returns True when it is.
 */
export function isSelected(s: Selection, r: Ref | ImportReviewRow): boolean {
  return s.kind === "filter" || s.rows.has(rowKey(r));
}

/**
 * Toggles one row. Changing a filter selection into single rows is not supported: clear it first.
 * @param s - The selection.
 * @param r - The row.
 * @returns A new selection, or the same one when it is a filter selection.
 */
export function toggleRow(s: Selection, r: ImportReviewRow): Selection {
  if (s.kind === "filter") return s;
  const rows = new Map(s.rows);
  if (rows.has(rowKey(r))) rows.delete(rowKey(r));
  else rows.set(rowKey(r), ref(r));
  return { kind: "rows", rows };
}

/**
 * Selects (or, when all are already selected, unselects) every row of the page.
 * @param s - The selection.
 * @param page - The rows on the page.
 * @returns A new selection, or the same one when it is a filter selection. Rows on other pages stay
 *   selected.
 */
export function togglePage(s: Selection, page: readonly ImportReviewRow[]): Selection {
  if (s.kind === "filter") return s;
  const rows = new Map(s.rows);
  const all = page.length > 0 && page.every((r) => rows.has(rowKey(r)));
  for (const r of page) {
    if (all) rows.delete(rowKey(r));
    else rows.set(rowKey(r), ref(r));
  }
  return { kind: "rows", rows };
}

/**
 * Selects every row that matches a filter, on all pages.
 * @param filter - The filter, resolved by the server when the action runs.
 * @param count - How many rows match now, for display.
 * @returns The selection.
 */
export function selectAllMatching(filter: ImportRowFilter, count: number): Selection {
  return { kind: "filter", filter, count };
}

/**
 * The `target` of an edit, skip, restore or revert request.
 * @param s - The selection.
 * @returns The filter, or the picked rows.
 */
export function toTarget(s: Selection): ImportRowTarget {
  return s.kind === "filter" ? { filter: s.filter } : { rows: [...s.rows.values()] };
}

/**
 * The sheets a selection touches; filter selections without a sheet filter touch both.
 * @param s - The selection.
 * @returns One or both sheets; none when nothing is selected.
 */
export function selectionSheets(s: Selection): Sheet[] {
  if (s.kind === "filter") return s.filter.sheet ? [s.filter.sheet] : ["expenses", "income"];
  return [...new Set([...s.rows.values()].map((r) => r.sheet))];
}

/**
 * The target narrowed to one sheet, for edits (the API edits one sheet at a time).
 * @param s - The selection.
 * @param sheet - The sheet to keep.
 * @returns The filter with that sheet, or the picked rows on it.
 */
export function targetForSheet(s: Selection, sheet: Sheet): ImportRowTarget {
  if (s.kind === "filter") return { filter: { ...s.filter, sheet } };
  return { rows: [...s.rows.values()].filter((r) => r.sheet === sheet) };
}

/**
 * Whether a selection has rows from both sheets, or may have.
 * @param s - The selection.
 * @returns True when only Date and Note can be edited.
 */
export function isMixed(s: Selection): boolean {
  return selectionSheets(s).length > 1;
}

/**
 * Status text for one row: what a screen reader and the badge say.
 * @param r - The row.
 * @returns "Ready", "Problem" or "Skipped".
 */
export function rowStatusLabel(r: ImportReviewRow): string {
  if (r.status === "skipped") return "Skipped";
  if (r.status === "problem") return "Problem";
  return "Ready";
}
