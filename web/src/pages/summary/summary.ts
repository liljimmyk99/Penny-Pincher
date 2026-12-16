import type { Schemas } from "../../api";

type Category = Schemas["MonthlySummary"]["spending"]["categories"][number];

/** Categories with spending this month, largest first (refunds can net a category to zero or below; those get no bar). */
export function rankedCategories(categories: Category[]): Category[] {
  return categories.filter((c) => c.total_cents > 0).sort((a, b) => b.total_cents - a.total_cents);
}

/** A category's share of combined net income, "34%"; "—" when there is no income. */
export function percentOfIncome(totalCents: number, netIncomeCents: number): string {
  if (netIncomeCents <= 0) return "—";
  return `${Math.round((totalCents / netIncomeCents) * 100)}%`;
}

/** Bar length as a percent of the largest total, with a visible minimum. */
export function barWidth(cents: number, maxCents: number): number {
  if (cents <= 0 || maxCents <= 0) return 0;
  return Math.max(2, Math.round((cents / maxCents) * 100));
}

/** Fallback slice colours (tokens.css `--chart-N`) for categories without a colour of their own. */
export const CHART_PALETTE_SIZE = 8;

/** The colour for a category's bar or slice. Saving always keeps its own colour. */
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

/** Slices of the spending donut, in ranked order, as percentages of the positive total. */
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

/** The CSS `conic-gradient(...)` for those slices. */
export function donutGradient(slices: DonutSlice[]): string {
  if (slices.length === 0) return "conic-gradient(var(--muted) 0 100%)";
  return `conic-gradient(${slices.map((s) => `${s.color} ${s.from.toFixed(3)}% ${s.to.toFixed(3)}%`).join(", ")})`;
}

/** The hero bar's three parts as whole percents of what they add up to; a negative part counts as 0. */
export function barSegments(savingCents: number, totalSpentCents: number, leftOverCents: number) {
  const saving = Math.max(savingCents, 0);
  const other = Math.max(totalSpentCents - savingCents, 0);
  const left = Math.max(leftOverCents, 0);
  const sum = saving + other + left;
  const pct = (n: number) => (sum > 0 ? (n / sum) * 100 : 0);
  return { saving: pct(saving), other: pct(other), left: pct(left) };
}
