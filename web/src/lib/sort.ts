/** Column sorting for the Transactions and Search tables (root AGENTS.md §6.5, §6.16). */

export type SortOrder = "asc" | "desc";
/** Decides the first click's direction and the menu's wording. */
export type SortKind = "date" | "text" | "amount";

export interface SortColumn<K extends string> {
  key: K;
  label: string;
  kind: SortKind;
}

export interface SortState<K extends string> {
  key: K;
  order: SortOrder;
}

/** Dates and amounts start largest (newest) first; text starts A→Z. */
export const firstOrder = (kind: SortKind): SortOrder => (kind === "text" ? "asc" : "desc");

/** A header click: the same column reverses, another column starts at its first order. */
export function nextSort<K extends string>(current: SortState<K>, column: SortColumn<K>): SortState<K> {
  if (current.key === column.key) return { key: column.key, order: current.order === "asc" ? "desc" : "asc" };
  return { key: column.key, order: firstOrder(column.kind) };
}

const ORDER_LABELS: Record<SortKind, Record<SortOrder, string>> = {
  date: { desc: "newest first", asc: "oldest first" },
  text: { asc: "A–Z", desc: "Z–A" },
  amount: { desc: "largest first", asc: "smallest first" },
};
export const orderLabel = (kind: SortKind, order: SortOrder) => ORDER_LABELS[kind][order];

/** The sort in `?sort=&order=`. An unknown column is the first one (date), newest first. */
export function readSort<K extends string>(columns: readonly SortColumn<K>[], sort: string | null, order: string | null): SortState<K> {
  const column = columns.find((c) => c.key === sort) ?? columns[0];
  return { key: column.key, order: order === "asc" || order === "desc" ? order : firstOrder(column.kind) };
}

/** The address values for a sort; null drops a parameter that holds its default. */
export function sortParams<K extends string>(columns: readonly SortColumn<K>[], state: SortState<K>) {
  const column = columns.find((c) => c.key === state.key) ?? columns[0];
  const isFirst = column === columns[0];
  return {
    sort: isFirst && state.order === firstOrder(column.kind) ? null : column.key,
    order: state.order === firstOrder(column.kind) ? null : state.order,
  };
}

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

/**
 * A sorted copy. Empty values (no note, no category) are always last; ties are
 * newest first, then the input's order.
 */
export function sortRows<T extends { date: string }>(
  rows: readonly T[],
  { order }: { order: SortOrder },
  value: (row: T) => string | number | null | undefined,
): T[] {
  const dir = order === "asc" ? 1 : -1;
  const empty = (v: string | number | null | undefined) => v === null || v === undefined || v === "";
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (empty(va) !== empty(vb)) return empty(va) ? 1 : -1;
    let c = 0;
    if (!empty(va)) c = typeof va === "number" && typeof vb === "number" ? va - vb : collator.compare(String(va), String(vb));
    return c * dir || b.date.localeCompare(a.date);
  });
}
