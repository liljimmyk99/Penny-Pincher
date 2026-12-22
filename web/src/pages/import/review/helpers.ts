import type { ImportReviewRow, ImportRowChanges, ImportRowFilter } from "../../../api";
import { daysInMonth, isDate } from "../../../lib/dates";

export type DateMode = "exact" | "day_of_month";

/**
 * The sheet a row comes from, in words.
 * @param r - The row.
 * @returns "Expenses" or "Income".
 */
export const sheetLabel = (r: Pick<ImportReviewRow, "sheet">) => (r.sheet === "expenses" ? "Expenses" : "Income");

/**
 * Builds the date part of a request, or an error text.
 * @param mode - Whether to set one date, or only the day in each row's own month.
 * @param exact - The date for "exact", `YYYY-MM-DD`.
 * @param day - The typed day for "day_of_month", 1 to 31.
 * @returns The change, an error text, or neither when the field is empty.
 */
export function dateChange(
  mode: DateMode,
  exact: string,
  day: string,
): { change?: NonNullable<ImportRowChanges["date"]>; error?: string } {
  if (mode === "exact") {
    if (!exact) return {};
    if (!isDate(exact)) return { error: "Enter a real date." };
    return { change: { mode: "exact", date: exact } };
  }
  if (!day.trim()) return {};
  const n = Number(day);
  if (!Number.isInteger(n) || n < 1 || n > 31) return { error: "Day of month is 1 to 31." };
  return { change: { mode: "day_of_month", day: n } };
}

/**
 * The line under the date fields: what will happen.
 * @param mode - Whether to set one date, or only the day in each row's own month.
 * @param exact - The date for "exact", `YYYY-MM-DD`.
 * @param day - The typed day for "day_of_month".
 * @returns The sentence to show.
 */
export function datePreview(mode: DateMode, exact: string, day: string): string {
  if (mode === "exact") return exact ? `Moves every selected row to ${exact}.` : "Leave empty to keep each row's date.";
  const n = Number(day);
  if (!day.trim() || !Number.isInteger(n)) return "Each row keeps its month and year.";
  const short = daysInMonth(2023, 2) < n ? " In months with fewer days, the last day of the month is used." : "";
  return `Each row keeps its month and year and moves to day ${n}.${short}`;
}

export interface MerchantGroup {
  spelling: string;
  rows: ImportReviewRow[];
  closest: string | null;
}

/**
 * One group per distinct spelling that no stored merchant matches exactly (skipped rows left out).
 * @param rows - The review rows. Income rows are ignored.
 * @returns The groups, most rows first. Case doesn't separate spellings; `closest` is null when
 *   nothing stored is close.
 */
export function groupMerchants(rows: readonly ImportReviewRow[]): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();
  for (const r of rows) {
    const name = r.merchant?.trim();
    if (r.sheet !== "expenses" || !name || r.status === "skipped" || r.merchant_match.kind === "exact") continue;
    const key = name.toLowerCase();
    const g = groups.get(key) ?? { spelling: name, rows: [], closest: r.merchant_match.similar[0] ?? null };
    g.rows.push(r);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || a.spelling.localeCompare(b.spelling));
}


/** The review list's quick views. Only `problem` and `skipped` exist on the server; the others are cut client-side. */
export type ReviewView = "all" | "problem" | "duplicates" | "edited" | "skipped";

/**
 * The sheet, year, month and search filters, applied to rows already fetched.
 * The "problem" and "skipped" views are not applied here; the server filters those.
 * @param rows - The rows; not changed.
 * @param view - The quick view. Only "duplicates" and "edited" have an effect.
 * @param f - The filters. Its `status` is ignored.
 * @returns The rows that match.
 */
export function filterRows(rows: readonly ImportReviewRow[], view: ReviewView, f: ImportRowFilter): ImportReviewRow[] {
  const q = f.q?.toLowerCase();
  return rows.filter((r) => {
    if (view === "duplicates" && !r.possible_duplicate) return false;
    if (view === "edited" && !r.edited) return false;
    if (f.sheet && r.sheet !== f.sheet) return false;
    if (f.year && r.date?.slice(0, 4) !== String(f.year)) return false;
    if (f.month && Number(r.date?.slice(5, 7)) !== f.month) return false;
    if (q && ![r.merchant, r.category, r.source, r.note].some((v) => v?.toLowerCase().includes(q))) return false;
    return true;
  });
}
