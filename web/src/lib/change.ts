import { formatCount } from "./format";
import { formatCents } from "./money";

/**
 * Change indicators (web/AGENTS.md "Change indicators"): colour by meaning,
 * not direction. Spending up is worse (orange), down is better (blue).
 * For Saving the meaning flips: saving more is better.
 * An arrow and a +/− sign always accompany the colour.
 */
export type ChangeTone = "worse" | "better" | "none";

/**
 * The colour meaning of a change between two periods.
 * @param deltaCents - Current minus previous. Only its sign is used, so a count works too.
 * @param isSaving - True for Saving, where going up is the good direction.
 * @returns `none` for no change, otherwise `worse` or `better`.
 */
export function changeTone(deltaCents: number, isSaving: boolean): ChangeTone {
  if (deltaCents === 0) return "none";
  return deltaCents > 0 !== isSaving ? "worse" : "better";
}

export interface Change {
  tone: ChangeTone;
  /** "▲", "▼", or "" when nothing changed. */
  arrow: string;
  /** "+$12.00", "−$3.50" or "$0.00". */
  amount: string;
  /** "+10%" / "−4%", or null when there was nothing last month to compare with. */
  percent: string | null;
}

/**
 * Current vs. previous period, in integer cents.
 * The previous period is the base of the percent, which is rounded to a whole number.
 * @param currentCents - The period shown, in integer cents (or a plain count with `unit` "count").
 * @param previousCents - The period it is compared with, in the same unit.
 * @param isSaving - True for Saving, which flips the tone.
 * @param unit - Whether the figures are money or a number of entries. Only `amount` depends on it.
 * @returns The tone, arrow, signed amount and percent to show. `percent` is null when nothing
 *   changed or the previous figure isn't above zero.
 */
export function describeChange(currentCents: number, previousCents: number, isSaving = false, unit: "cents" | "count" = "cents"): Change {
  const delta = currentCents - previousCents;
  const percent =
    previousCents > 0 && delta !== 0
      ? `${delta > 0 ? "+" : "−"}${Math.round((Math.abs(delta) / previousCents) * 100)}%`
      : null;
  return {
    tone: changeTone(delta, isSaving),
    arrow: delta === 0 ? "" : delta > 0 ? "▲" : "▼",
    amount: unit === "count" ? `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatCount(Math.abs(delta))}` : formatCents(delta, { showPlus: true }),
    percent,
  };
}

/**
 * The change as words, for a row's accessible name. The figures come first, in the order
 * the badge shows them, so the name contains the visible text (WCAG 2.5.3, #179).
 * @param current - The period shown, in integer cents (or a count).
 * @param previous - The period it is compared with, in the same unit.
 * @param saving - True for Saving, which flips better and worse.
 * @param unit - Whether the figures are money or a number of entries.
 * @returns For example "+$12.00 (+10%), worse than last month". It always says "last month"; Trends
 *   replaces those words.
 */
export function changeWords(current: number, previous: number, saving = false, unit: "cents" | "count" = "cents"): string {
  const c = describeChange(current, previous, saving, unit);
  if (c.tone === "none") return "no change vs. last month";
  return `${c.amount}${c.percent ? ` (${c.percent})` : ""}, ${c.tone === "worse" ? "worse" : "better"} than last month`;
}
