import type { SearchFilter } from "../../api";

/** The search and its filters live in the URL, so reloads, back and shared links keep them. */
export function filterFromParams(p: URLSearchParams): SearchFilter {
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
  const source = p.get("source");
  if (source) filter.source_id = source;
  const min = int("min", 0, Number.MAX_SAFE_INTEGER);
  if (min !== undefined) filter.min_amount_cents = min;
  const max = int("max", 0, Number.MAX_SAFE_INTEGER);
  if (max !== undefined) filter.max_amount_cents = max;
  if (p.get("refunds") === "1") filter.refunds_only = true;
  return filter;
}

export function paramsFromFilter(f: SearchFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.type) p.set("type", f.type);
  if (f.year != null) p.set("year", String(f.year));
  if (f.month != null) p.set("month", String(f.month));
  if (f.category_id) p.set("category", f.category_id);
  if (f.source_id) p.set("source", f.source_id);
  if (f.min_amount_cents != null) p.set("min", String(f.min_amount_cents));
  if (f.max_amount_cents != null) p.set("max", String(f.max_amount_cents));
  if (f.refunds_only) p.set("refunds", "1");
  return p;
}

/** True when anything narrows the search beyond the text. */
export function hasFilters(f: SearchFilter): boolean {
  return Object.keys(f).some((k) => k !== "q");
}
