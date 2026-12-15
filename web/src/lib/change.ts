import { formatCount } from "./format";
import { formatCents } from "./money";

/**
 * Change indicators (web/AGENTS.md "Change indicators"): colour by meaning,
 * not direction. Spending up is worse (orange), down is better (blue).
 * For Saving the meaning flips: saving more is better.
 * An arrow and a +/− sign always accompany the colour.
 */
export type ChangeTone = "worse" | "better" | "none";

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

/** Current vs. previous period, in integer cents. */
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
 */
export function changeWords(current: number, previous: number, saving = false, unit: "cents" | "count" = "cents"): string {
  const c = describeChange(current, previous, saving, unit);
  if (c.tone === "none") return "no change vs. last month";
  return `${c.amount}${c.percent ? ` (${c.percent})` : ""}, ${c.tone === "worse" ? "worse" : "better"} than last month`;
}
