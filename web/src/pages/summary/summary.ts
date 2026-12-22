import type { Schemas } from "../../api";

type Category = Schemas["MonthlySummary"]["spending"]["categories"][number];

/**
 * Categories with spending this month, largest first (refunds can net a category to zero or below; those get no bar).
 * @param categories - The month's categories; not changed.
 * @returns The ones to draw.
 */
export function rankedCategories(categories: Category[]): Category[] {
  return categories.filter((c) => c.total_cents > 0).sort((a, b) => b.total_cents - a.total_cents);
}

/**
 * A category's share of combined net income, "34%"; "—" when there is no income.
 * @param totalCents - The amount, in integer cents.
 * @param netIncomeCents - Combined net income, in integer cents.
 * @returns A whole percent, or "—".
 */
export function percentOfIncome(totalCents: number, netIncomeCents: number): string {
  if (netIncomeCents <= 0) return "—";
  return `${Math.round((totalCents / netIncomeCents) * 100)}%`;
}

/**
 * Bar length as a percent of the largest total, with a visible minimum.
 * @param cents - The bar's amount.
 * @param maxCents - The largest amount.
 * @returns 0 for nothing or less, else a whole percent of at least 2.
 */
export function barWidth(cents: number, maxCents: number): number {
  if (cents <= 0 || maxCents <= 0) return 0;
  return Math.max(2, Math.round((cents / maxCents) * 100));
}

/** Fallback slice colours (tokens.css `--chart-N`) for categories without a colour of their own. */
export const CHART_PALETTE_SIZE = 8;

/**
 * The colour for a category's bar or slice. Saving always keeps its own colour.
 * @param category - The category. Its id must be numeric when it has no colour.
 * @returns A CSS colour.
 */
export function categoryColor(category: Pick<Category, "category_id" | "is_saving" | "color">): string {
  if (category.is_saving) return "var(--saving-bar)";
  // By id, not rank, so it is the same on every screen and month.
  return category.color ?? `var(--chart-${(Number(category.category_id) % CHART_PALETTE_SIZE) + 1})`;
}

export interface DonutSlice {
  id: string;
  from: number;
  to: number;
  color: string;
}

/**
 * Slices of the spending donut, in ranked order, as percentages of the positive total.
 * @param ranked - Categories from `rankedCategories`.
 * @returns The slices; none when the total is 0.
 */
export function donutSlices(ranked: Category[]): DonutSlice[] {
  const total = ranked.reduce((sum, c) => sum + c.total_cents, 0);
  if (total <= 0) return [];
  let used = 0;
  return ranked.map((c) => {
    const from = (used / total) * 100;
    used += c.total_cents;
    return { id: c.category_id, from, to: (used / total) * 100, color: categoryColor(c) };
  });
}

/**
 * The CSS `conic-gradient(...)` for those slices.
 * @param slices - The slices.
 * @returns The CSS value; a plain ring when there are none.
 */
export function donutGradient(slices: DonutSlice[]): string {
  if (slices.length === 0) return "conic-gradient(var(--muted) 0 100%)";
  return `conic-gradient(${slices.map((s) => `${s.color} ${s.from.toFixed(3)}% ${s.to.toFixed(3)}%`).join(", ")})`;
}

/**
 * The hero bar's parts as percents (not rounded) of what they add up to; a negative part counts as 0.
 * In an overspent month `over` is the share of the bar beyond net income, and saving and other
 * spending are scaled into the rest.
 * @param savingCents - What was saved, in integer cents.
 * @param totalSpentCents - Everything spent, saving included.
 * @param leftOverCents - Net income minus everything spent; may be negative.
 * @returns The four percents; all 0 when there is nothing.
 */
export function barSegments(savingCents: number, totalSpentCents: number, leftOverCents: number) {
  const saving = Math.max(savingCents, 0);
  const other = Math.max(totalSpentCents - savingCents, 0);
  const left = Math.max(leftOverCents, 0);
  const sum = saving + other + left;
  /**
   * A part's share of the bar.
   * @param n - The part, in integer cents.
   * @returns A percent, 0 when the bar is empty.
   */
  const pct = (n: number) => (sum > 0 ? (n / sum) * 100 : 0);
  const over = Math.min(pct(Math.max(-leftOverCents, 0)), 100);
  const covered = 1 - over / 100;
  return { saving: pct(saving) * covered, other: pct(other) * covered, left: pct(left), over };
}
