import type { Schemas } from "../api/types";

/**
 * The user's display formats (Settings › Preferences, root §6.15, #256): one
 * place every amount, count, date and percent is written from.
 *
 * The current formats are module state, set by `FormatScope` (src/shell) from
 * `GET /v1/me/preferences` before the screens render, so plain functions
 * (`formatCents`, chart labels, toasts) read them without a hook. A change of
 * format remounts the screens under `FormatScope`, so everything redraws.
 * Display only: amounts stay integer cents and dates `YYYY-MM-DD` everywhere else.
 */

export type NumberFormat = Schemas["NumberFormat"];
export type DateFormat = Schemas["DateFormat"];
export type WeekStart = Schemas["WeekStart"];

export interface Formats {
  symbol: string;
  numberFormat: NumberFormat;
  dateFormat: DateFormat;
  weekStart: WeekStart;
  showCents: boolean;
}

export const DEFAULT_FORMATS: Formats = {
  symbol: "$",
  numberFormat: "comma_dot",
  dateFormat: "mdy",
  weekStart: "sunday",
  showCents: true,
};

let current: Formats = DEFAULT_FORMATS;

/**
 * The formats every helper currently reads.
 * @returns The user's formats, or the defaults until they are set.
 */
export function getFormats(): Formats {
  return current;
}

/**
 * Sets the formats every helper reads. Tests reset it with `setFormats(DEFAULT_FORMATS)`.
 * @param next - The formats to use from now on. Nothing re-renders by itself.
 */
export function setFormats(next: Formats): void {
  current = next;
}

/**
 * Picks the display formats out of the API's preferences.
 * @param prefs - The preferences from `GET /v1/me/preferences`.
 * @returns The same settings under this module's names.
 */
export function formatsFrom(prefs: Pick<Schemas["Preferences"], "currency_symbol" | "number_format" | "date_format" | "week_start" | "show_cents">): Formats {
  return {
    symbol: prefs.currency_symbol,
    numberFormat: prefs.number_format,
    dateFormat: prefs.date_format,
    weekStart: prefs.week_start,
    showCents: prefs.show_cents,
  };
}

/**
 * A string that changes whenever anything shown would.
 * @param f - The formats to describe.
 * @returns A key for remounting what is under `FormatScope`.
 */
export function formatsKey(f: Formats): string {
  return [f.symbol, f.numberFormat, f.dateFormat, f.weekStart, f.showCents].join("|");
}

/**
 * Grouping and decimal separators: 1,234.56 · 1.234,56 · 1 234,56 (a narrow no-break space).
 * @param numberFormat - The format to read; the user's current one by default.
 * @returns The two characters.
 */
export function separators(numberFormat: NumberFormat = current.numberFormat): { group: string; decimal: string } {
  switch (numberFormat) {
    case "dot_comma":
      return { group: ".", decimal: "," };
    case "space_comma":
      return { group: " ", decimal: "," };
    default:
      return { group: ",", decimal: "." };
  }
}

/**
 * Groups the digits of a non-negative integer: 1234567 -> "1,234,567". No floats involved.
 * @param whole - A non-negative integer.
 * @param numberFormat - The format to use; the user's current one by default.
 * @returns The digits with group separators, with no sign or decimals.
 */
export function groupDigits(whole: number | bigint, numberFormat: NumberFormat = current.numberFormat): string {
  const digits = String(whole);
  const { group } = separators(numberFormat);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, group);
}

/**
 * A whole count with the user's grouping: 1214 -> "1,214" (or "1.214", "1 214").
 * @param n - The count. A fraction is cut off; a negative number gets a "−".
 * @param f - The formats to use; the user's current ones by default.
 * @returns The grouped number.
 */
export function formatCount(n: number, f: Formats = current): string {
  const sign = n < 0 ? "−" : "";
  return sign + groupDigits(Math.abs(Math.trunc(n)), f.numberFormat);
}

/**
 * A ratio as a percent with `digits` decimals in the user's decimal separator: 0.234 -> "23.4%".
 * @param ratio - A fraction of one, not a percentage: 0.5 is 50%.
 * @param digits - Decimals to show.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The percent with its sign, without digit grouping.
 */
export function formatPercent(ratio: number, digits = 1, f: Formats = current): string {
  return `${(ratio * 100).toFixed(digits).replace(".", separators(f.numberFormat).decimal)}%`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A calendar date `YYYY-MM-DD` in full: 12/31/2026, 31/12/2026 or 2026-12-31.
 * @param date - `YYYY-MM-DD`. Anything after the first ten characters is ignored.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The date with its year.
 */
export function formatDate(date: string, f: Formats = current): string {
  const [y, m, d] = date.slice(0, 10).split("-");
  switch (f.dateFormat) {
    case "dmy":
      return `${d}/${m}/${y}`;
    case "iso":
      return `${y}-${m}-${d}`;
    default:
      return `${m}/${d}/${y}`;
  }
}

/**
 * A calendar date without its year, for lists inside one month: Oct 3, 3 Oct, or 10-03.
 * @param date - `YYYY-MM-DD`.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The day and month.
 */
export function formatShortDate(date: string, f: Formats = current): string {
  const [, m, d] = date.split("-");
  switch (f.dateFormat) {
    case "dmy":
      return `${Number(d)} ${MONTHS_SHORT[Number(m) - 1]}`;
    case "iso":
      return `${m}-${d}`;
    default:
      return `${MONTHS_SHORT[Number(m) - 1]} ${Number(d)}`;
  }
}

/**
 * Two digits, with a leading zero when needed.
 * @param n - A month, day or minute number.
 * @returns For example "05".
 */
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * An instant (ISO timestamp) in the viewer's time zone: the date as above, then "3:04 PM".
 * @param iso - An ISO 8601 timestamp from the API.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The local date and 12-hour time, separated by a comma.
 */
export function formatDateTime(iso: string, f: Formats = current): string {
  const t = new Date(iso);
  const date = formatDay(iso, f);
  const hours = t.getHours();
  const time = `${hours % 12 || 12}:${pad(t.getMinutes())} ${hours < 12 ? "AM" : "PM"}`;
  return `${date}, ${time}`;
}

/**
 * The local calendar day of a timestamp, in the date format ("12/31/2026").
 * @param iso - An ISO 8601 timestamp from the API.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The date in the viewer's time zone.
 */
export function formatDay(iso: string, f: Formats = current): string {
  const d = new Date(iso);
  return formatDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, f);
}

/**
 * 0 (Sunday) or 1 (Monday): the first column of any week-based view.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The day's number, as `Date.getDay()` counts.
 * @param f - The formats to use; the user's current ones by default.
 * @returns The day's number, as `Date.getDay()` counts.
 */
export function firstDayOfWeek(f: Formats = current): 0 | 1 {
  return f.weekStart === "monday" ? 1 : 0;
}
