import type { SearchFilter, SearchSort } from "../../api";
import type { SortColumn } from "../../lib/sort";

/**
 * The search and its filters live in the URL, so reloads, back and shared links keep them.
 * @param p - The URL's query parameters. Values that aren't valid are ignored.
 * @returns The filter. Amounts are integer cents.
 */
export function filterFromParams(p: URLSearchParams): SearchFilter {
  /**
   * Reads a whole-number parameter.
   * @param key - The parameter's name.
   * @param min - The smallest value allowed.
   * @param max - The largest value allowed.
   * @returns The number, or undefined when it is missing, not a number or out of range.
   */
  const int = (key: string, min: number, max: number) => {
    const raw = p.get(key);
    if (raw === null || !/^\d+$/.test(raw)) return undefined;
    const n = Number(raw);
    return n >= min && n <= max ? n : undefined;
  };
  const type = p.get("type");
  const filter: SearchFilter = {};
  const q = p.get("q")?.trim();
  if (q) filter.q = q.slice(0, 200);
  if (type === "expense" || type === "income") filter.type = type;
  const year = int("year", 1900, 9999);
  if (year !== undefined) filter.year = year;
  const month = int("month", 1, 12);
  if (month !== undefined) filter.month = month;
  const category = p.get("category");
  if (category) filter.category_id = category;
  const label = p.get("label");
  if (label) filter.label_id = label;
  const source = p.get("source");
  if (source) filter.source_id = source;
  const min = int("min", 0, Number.MAX_SAFE_INTEGER);
  if (min !== undefined) filter.min_amount_cents = min;
  const max = int("max", 0, Number.MAX_SAFE_INTEGER);
  if (max !== undefined) filter.max_amount_cents = max;
  if (p.get("refunds") === "1") filter.refunds_only = true;
  // Category, label and refunds only belong to Transactions, a source to Incomes: an old link with them picks the tab.
  return withType(filter, filter.type ?? (filter.category_id || filter.label_id || filter.refunds_only ? "expense" : filter.source_id ? "income" : undefined));
}

/**
 * The filter on another tab, without the filters that tab doesn't offer.
 * @param f - The filter; not changed.
 * @param type - The new tab's type; undefined for All.
 * @returns The new filter.
 */
export function withType(f: SearchFilter, type: SearchFilter["type"]): SearchFilter {
  const next = { ...f, type };
  if (type !== "expense") {
    delete next.category_id;
    delete next.label_id;
    delete next.refunds_only;
  }
  if (type !== "income") delete next.source_id;
  if (!type) delete next.type;
  return next;
}

/**
 * The reverse of `filterFromParams`.
 * @param f - The filter.
 * @returns The query parameters, without the sort order.
 */
export function paramsFromFilter(f: SearchFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.type) p.set("type", f.type);
  if (f.year != null) p.set("year", String(f.year));
  if (f.month != null) p.set("month", String(f.month));
  if (f.category_id) p.set("category", f.category_id);
  if (f.label_id) p.set("label", f.label_id);
  if (f.source_id) p.set("source", f.source_id);
  if (f.min_amount_cents != null) p.set("min", String(f.min_amount_cents));
  if (f.max_amount_cents != null) p.set("max", String(f.max_amount_cents));
  if (f.refunds_only) p.set("refunds", "1");
  return p;
}

/**
 * True when anything narrows the search beyond the text and the tab.
 * @param f - The filter.
 * @returns True when there is something for "Clear filters" to clear.
 */
export function hasFilters(f: SearchFilter): boolean {
  return Object.keys(f).some((k) => k !== "q" && k !== "type");
}

/** The server sorts every match (root §6.16), so the order holds across "Load more". */
export const SEARCH_COLUMNS: SortColumn<SearchSort>[] = [
  { key: "date", label: "Date", kind: "date" },
  { key: "name", label: "Merchant or source", kind: "text" },
  { key: "category", label: "Category", kind: "text" },
  { key: "note", label: "Note", kind: "text" },
  { key: "amount", label: "Amount", kind: "amount" },
];
