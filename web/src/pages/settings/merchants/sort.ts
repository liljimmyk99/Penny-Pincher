import type { Schemas } from "../../../api";
import { readSort, type SortColumn, type SortState } from "../../../lib/sort";

export type MerchantSort = SortState<"entries" | "name">;

export const MERCHANT_COLUMNS: SortColumn<MerchantSort["key"]>[] = [
  { key: "entries", label: "Entries", kind: "amount" },
  { key: "name", label: "Name", kind: "text" },
];

const STORAGE_KEY = "merchants-sort";

/**
 * The order chosen earlier in this browser session.
 * @returns The sort; fewest entries first when none was chosen.
 */
export function storedSort(): MerchantSort {
  const [key, order] = (window.sessionStorage.getItem(STORAGE_KEY) ?? "entries:asc").split(":");
  return readSort(MERCHANT_COLUMNS, key, order ?? null);
}

/**
 * Remembers the order for this browser session.
 * @param sort - The sort to keep.
 */
export function storeSort(sort: MerchantSort) {
  window.sessionStorage.setItem(STORAGE_KEY, `${sort.key}:${sort.order}`);
}

/**
 * A sorted copy. Merchants with the same count are by name A to Z in both directions.
 * @param merchants - The merchants; not changed.
 * @param sort - The column and direction.
 * @returns A new array.
 */
export function sortMerchants(merchants: readonly Schemas["Merchant"][], { key, order }: MerchantSort) {
  const dir = order === "asc" ? 1 : -1;
  return [...merchants].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    return key === "name" ? byName * dir : ((a.entry_count ?? 0) - (b.entry_count ?? 0)) * dir || byName;
  });
}
