import type { Schemas } from "../../api";
import { formatMonth, monthBounds, shiftMonth } from "../../lib/dates";
import { formatDate } from "../../lib/format";

type Trend = Schemas["SavedTrend"];
type Bucket = Schemas["CustomTrend"]["buckets"][number];
export type Measure = Schemas["TrendMeasure"];

export type Range = Schemas["TrendRange"];

/** The time range choices, in the order the New trend dialog lists them. */
export const RANGES: { value: Range; label: string }[] = [
  { value: "last_3", label: "Last 3 months" },
  { value: "last_6", label: "Last 6 months" },
  { value: "last_12", label: "Last 12 months" },
  { value: "last_24", label: "Last 24 months" },
  { value: "all", label: "All time" },
  { value: "since", label: "Since a date" },
];

const RANGE_MONTHS: Partial<Record<Range, number>> = { last_3: 3, last_6: 6, last_12: 12, last_24: 24 };

/** Where "All time" asks from (the API returns at most 1200 monthly buckets); leading empty months are trimmed. */
export const ALL_TIME_FROM = "1970-01-01";

/**
 * A saved trend's charted period, ending with the current month.
 * @param t - The trend's range.
 * @param currentMonth - `YYYY-MM`.
 * @returns The first and last date, `YYYY-MM-DD`, both inclusive.
 */
export function trendRange(t: Pick<Trend, "range" | "since_date">, currentMonth: string) {
  const to = monthBounds(currentMonth).last;
  const months = RANGE_MONTHS[t.range];
  if (months) return { from: monthBounds(shiftMonth(currentMonth, 1 - months)).first, to };
  return { from: (t.range === "since" && t.since_date) || ALL_TIME_FROM, to };
}

/**
 * What to fetch: the range, widened back to January 1 so Year to date is whole (last 3 months in July, say).
 * @param t - The trend's range.
 * @param currentMonth - `YYYY-MM`.
 * @returns The first and last date, `YYYY-MM-DD`, both inclusive.
 */
export function fetchRange(t: Pick<Trend, "range" | "since_date">, currentMonth: string) {
  const range = trendRange(t, currentMonth);
  const jan1 = `${currentMonth.slice(0, 4)}-01-01`;
  return { from: range.from < jan1 ? range.from : jan1, to: range.to };
}

/**
 * A since date this year that isn't the 1st: widening to January 1 and cutting by whole months
 * would count the days before it, so the range is fetched exactly and the wide fetch only feeds
 * Year to date (as on the Mac).
 * @param t - The trend's range.
 * @param currentMonth - `YYYY-MM`.
 * @returns True when the range needs its own request.
 */
export function needsExactFetch(t: Pick<Trend, "range" | "since_date">, currentMonth: string): boolean {
  return t.range === "since" && !!t.since_date && t.since_date.startsWith(currentMonth.slice(0, 4)) && !t.since_date.endsWith("-01");
}

/**
 * The fetched trend cut back to the trend's range (and, for "All time", from the first match):
 * what is charted, listed per category and used for every stat but Year to date.
 * @param data - The fetched trend.
 * @param t - The trend's range.
 * @param currentMonth - `YYYY-MM`.
 * @returns The buckets, and the series per category with new totals (undefined unless split).
 *   Categories with nothing in the range are left out.
 */
export function toRange(data: Schemas["CustomTrend"], t: Pick<Trend, "range" | "since_date">, currentMonth: string) {
  const first = trendRange(t, currentMonth).from.slice(0, 7);
  /**
   * Drops the months before the range.
   * @param bs - The buckets.
   * @returns The rest.
   */
  const inRange = (bs: Bucket[]) => bs.filter((b) => b.period >= first);
  const buckets = inRange(data.buckets);
  const skip = leadingEmpty(t, buckets);
  /**
   * Adds up one figure over some buckets.
   * @param bs - The buckets.
   * @param k - The figure.
   * @returns The sum.
   */
  const sum = (bs: Bucket[], k: "total_cents" | "count") => bs.reduce((a, b) => a + b[k], 0);
  const series = data.series
    ?.map((s) => {
      const bs = inRange(s.buckets).slice(skip);
      return { ...s, buckets: bs, total_cents: sum(bs, "total_cents"), count: sum(bs, "count") };
    })
    .filter((s) => s.buckets.some((b) => b.total_cents !== 0 || b.count !== 0));
  return { buckets: buckets.slice(skip), series };
}

/**
 * "Last 12 months", "All time" or "Since March 2025".
 * @param t - The trend's range.
 * @returns The label.
 */
export function rangeLabel(t: Pick<Trend, "range" | "since_date">): string {
  if (t.range === "since" && t.since_date) return `Since ${formatMonth(t.since_date.slice(0, 7))}`;
  return RANGES.find((r) => r.value === t.range)?.label ?? "";
}

/**
 * How many leading buckets to drop: the empty months before the first match, for "All time" only.
 * @param t - The trend's range.
 * @param buckets - The buckets, oldest first.
 * @returns The number to drop. When all are empty, the last one is kept.
 */
export function leadingEmpty(t: Pick<Trend, "range">, buckets: Bucket[]): number {
  if (t.range !== "all") return 0;
  const i = buckets.findIndex((b) => b.total_cents !== 0 || b.count !== 0);
  return i < 0 ? Math.max(0, buckets.length - 1) : i;
}

/**
 * "Last purchase today", "… yesterday", "… 5 days ago", or "… on <date>" when it is dated after
 * today (a template copy later this month); null when nothing ever matched.
 * @param lastDate - The latest matching expense's date, `YYYY-MM-DD`, or null.
 * @param today - `YYYY-MM-DD`.
 * @returns The sentence, or null.
 */
export function lastPurchase(lastDate: string | null, today: string): string | null {
  if (!lastDate) return null;
  if (lastDate > today) return `Last purchase on ${formatDate(lastDate)}`;
  /**
   * A date as UTC midnight, so clock changes don't affect the count of days.
   * @param d - `YYYY-MM-DD`.
   * @returns Milliseconds since 1970.
   */
  const day = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const n = Math.round((day(today) - day(lastDate)) / 86_400_000);
  return `Last purchase ${n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`}`;
}

/**
 * The value a bucket charts for a measure (cents, or a count of expenses).
 * @param b - The bucket.
 * @param measure - The measure.
 * @returns The figure.
 */
export const valueOf = (b: Bucket, measure: Measure) => (measure === "count" ? b.count : b.total_cents);

/**
 * "Merchant: Name", "Category: Name" or "Note contains “text”", plus " · Category" when narrowed.
 * @param t - The trend.
 * @param merchantName - The matched merchant's name; null shows "—".
 * @param categoryName - The matched or narrowing category's name; null shows "—".
 * @returns The text.
 */
export function describeMatch(t: Trend, merchantName: string | null, categoryName: string | null): string {
  if (t.match_type === "category") return `Category: ${categoryName ?? "—"}`;
  const match = t.match_type === "merchant" ? `Merchant: ${merchantName ?? "—"}` : `Note contains “${t.match_text ?? ""}”`;
  return t.category_id ? `${match} · ${categoryName ?? "—"}` : match;
}

/**
 * Does this expense or refund belong to the trend? (Mirrors the API's filter.)
 * @param e - The expense or refund.
 * @param t - The trend's match. Its time range isn't checked.
 * @returns True when it belongs.
 */
export function matchesTrend(e: Schemas["Expense"], t: Pick<Trend, "match_type" | "merchant_id" | "category_id" | "match_text">): boolean {
  if (t.category_id && e.category_id !== t.category_id) return false;
  if (t.match_type === "merchant") return e.merchant.id === t.merchant_id;
  if (t.match_type === "category") return true;
  return (e.note ?? "").toLocaleLowerCase().includes((t.match_text ?? "").toLocaleLowerCase());
}

/**
 * Address of the Transactions screen narrowed to a trend's matches in a month.
 * @param t - The trend.
 * @param month - The month, `YYYY-MM`.
 * @param merchantName - The matched merchant's name. Without it the link doesn't filter by
 *   merchant.
 * @returns The path with its query.
 */
export function transactionsLink(t: Trend, month: string, merchantName: string | null): string {
  const p = new URLSearchParams({ month });
  if (t.category_id) p.set("category", t.category_id);
  if (t.match_type === "merchant" && merchantName) p.set("q", merchantName);
  if (t.match_type === "note" && t.match_text) p.set("q", t.match_text);
  return `/transactions?${p.toString()}`;
}

export interface TrendStats {
  /** Total for the calendar year of `currentMonth`, in the chosen measure. */
  ytd: number;
  /** Mean per month since the first month with a match, through the current month. */
  monthlyAverage: number;
  /** The current month and the one before it, for the change indicator. */
  current: number;
  previous: number;
  peak: { period: string; value: number } | null;
  /** Total spent ÷ number of expenses (cents), null when there were none. */
  perVisitCents: number | null;
  /** First month in the range with a match. */
  since: string | null;
}

/**
 * Works out a trend's figures from its monthly buckets.
 * @param buckets - The buckets, oldest first.
 * @param measure - Amounts or counts; `perVisitCents` is an amount either way.
 * @param currentMonth - `YYYY-MM`.
 * @returns The figures: integer cents, or counts for the "count" measure.
 */
export function trendStats(buckets: Bucket[], measure: Measure, currentMonth: string): TrendStats {
  const year = currentMonth.slice(0, 4);
  const values = buckets.map((b) => valueOf(b, measure));
  const firstHit = buckets.findIndex((b) => b.total_cents !== 0 || b.count !== 0);
  const tracked = firstHit < 0 ? [] : values.slice(firstHit);
  /**
   * Adds up numbers.
   * @param xs - The numbers.
   * @returns The sum.
   */
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  let peak: TrendStats["peak"] = null;
  buckets.forEach((b, i) => {
    if (values[i] > 0 && (!peak || values[i] > peak.value)) peak = { period: b.period, value: values[i] };
  });
  const totalCents = sum(buckets.map((b) => b.total_cents));
  const visits = sum(buckets.map((b) => b.count));
  /**
   * One month's figure.
   * @param month - `YYYY-MM`.
   * @returns The figure; 0 when the month isn't in the buckets.
   */
  const at = (month: string) => {
    const i = buckets.findIndex((b) => b.period === month);
    return i < 0 ? 0 : values[i];
  };
  return {
    ytd: sum(buckets.flatMap((b, i) => (b.period.startsWith(year) ? [values[i]] : []))),
    monthlyAverage: tracked.length ? Math.round(sum(tracked) / tracked.length) : 0,
    current: at(currentMonth),
    previous: at(shiftMonth(currentMonth, -1)),
    peak,
    perVisitCents: visits > 0 ? Math.round(totalCents / visits) : null,
    since: firstHit < 0 ? null : buckets[firstHit].period,
  };
}
