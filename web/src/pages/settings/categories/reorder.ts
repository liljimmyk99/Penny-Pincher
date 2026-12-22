/**
 * Moves `id` to position `to` among the movable rows. Pinned rows keep their
 * place (by default the locked ones; pass `pinned` to change that, e.g.
 * `() => false` when every row may move). Returns the full new id order, or
 * null when nothing would change.
 * @param rows - The rows in their current order; not changed.
 * @param id - The row to move.
 * @param to - The new index among the movable rows, from 0.
 * @param pinned - Whether a row keeps its place.
 * @returns The ids in the new order. Null also when the row can't move or `to` is out of range.
 */
export function moveAmongUnlocked<T extends { id: string; locked: boolean }>(
  rows: readonly T[],
  id: string,
  to: number,
  pinned: (row: T) => boolean = (r) => r.locked,
): string[] | null {
  const movable = rows.filter((r) => !pinned(r));
  const from = movable.findIndex((r) => r.id === id);
  if (from < 0 || to < 0 || to >= movable.length || from === to) return null;
  const next = movable.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  let k = 0;
  return rows.map((r) => (pinned(r) ? r.id : next[k++].id));
}
