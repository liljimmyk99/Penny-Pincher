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

/**
 * Dates and amounts start largest (newest) first; text starts A→Z.
 * @param kind - What the column holds.
 * @returns The direction of a column's first click.
 */
export const firstOrder = (kind: SortKind): SortOrder => (kind === "text" ? "asc" : "desc");

/**
 * A header click: the same column reverses, another column starts at its first order.
 * @param current - The sort in effect.
 * @param column - The column that was clicked.
 * @returns The sort to apply.
 */
export function nextSort<K extends string>(current: SortState<K>, column: SortColumn<K>): SortState<K> {
  if (current.key === column.key) return { key: column.key, order: current.order === "asc" ? "desc" : "asc" };
  return { key: column.key, order: firstOrder(column.kind) };
}

const ORDER_LABELS: Record<SortKind, Record<SortOrder, string>> = {
  date: { desc: "newest first", asc: "oldest first" },
  text: { asc: "A–Z", desc: "Z–A" },
  amount: { desc: "largest first", asc: "smallest first" },
};
/**
 * The words for a direction, such as "newest first" or "A–Z".
 * @param kind - What the column holds.
 * @param order - The direction.
 * @returns The wording for the sort menu.
 */
export const orderLabel = (kind: SortKind, order: SortOrder) => ORDER_LABELS[kind][order];

/**
 * The sort in `?sort=&order=`. An unknown column is the first one (date), newest first.
 * An unknown direction is the column's first order.
 * @param columns - The table's columns; the first one is the default.
 * @param sort - The `sort` parameter, or null when absent.
 * @param order - The `order` parameter, or null when absent.
 * @returns The sort to apply.
 */
export function readSort<K extends string>(columns: readonly SortColumn<K>[], sort: string | null, order: string | null): SortState<K> {
  const column = columns.find((c) => c.key === sort) ?? columns[0];
  return { key: column.key, order: order === "asc" || order === "desc" ? order : firstOrder(column.kind) };
}

/**
 * The address values for a sort; null drops a parameter that holds its default.
 * @param columns - The table's columns; the first one is the default.
 * @param state - The sort in effect.
 * @returns The `sort` and `order` parameters, both null for the default sort.
 */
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
 * Text compares without regard to case or accents.
 * @param rows - The rows; not changed.
 * @param state - The sort in effect; only its direction is used here.
 * @param value - Reads the sorted column from a row. Two numbers compare as numbers, anything else
 *   as text.
 * @returns A new array.
 */
export function sortRows<T extends { date: string }>(
  rows: readonly T[],
  { order }: { order: SortOrder },
  value: (row: T) => string | number | null | undefined,
): T[] {
  const dir = order === "asc" ? 1 : -1;
  /**
   * Whether a value counts as empty, so it sorts last in both directions.
   * @param v - The column's value.
   * @returns True for null, undefined and "".
   */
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
