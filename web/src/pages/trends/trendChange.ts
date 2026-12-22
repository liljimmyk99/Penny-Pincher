import type { Schemas } from "../../api";
import { changeTone, type ChangeTone } from "../../lib/change";

export type Series = Schemas["CategoryTrendSeries"];

/**
 * Adds up the months from January.
 * @param values - Twelve monthly figures.
 * @param throughIndex - The last month to include, 0 for January.
 * @returns The sum.
 */
const sum = (values: number[], throughIndex: number) => values.slice(0, throughIndex + 1).reduce((a, b) => a + b, 0);

/** Figures for one series in one month (`index` 0 = January). All integer cents. */
export interface MonthFigures {
  spend: number;
  /** The previous month; January compares with last year's December. */
  previousMonth: number;
  sameMonthLastYear: number;
  ytd: number;
  ytdLastYear: number;
}

/**
 * Reads one month's figures from a series.
 * @param s - The series.
 * @param index - The month, 0 for January.
 * @returns The figures. Year to date includes the month itself, in both years.
 */
export function monthFigures(s: Series, index: number): MonthFigures {
  return {
    spend: s.this_year_cents[index],
    previousMonth: index === 0 ? s.last_year_cents[11] : s.this_year_cents[index - 1],
    sameMonthLastYear: s.last_year_cents[index],
    ytd: sum(s.this_year_cents, index),
    ytdLastYear: sum(s.last_year_cents, index),
  };
}

/**
 * Tone of a change in a series: orange worse, blue better, flipped for Saving.
 * @param s - The series.
 * @param current - The newer figure.
 * @param previous - The figure it is compared with.
 * @returns The tone.
 */
export function seriesTone(s: Pick<Series, "is_saving">, current: number, previous: number): ChangeTone {
  return changeTone(current - previous, s.is_saving);
}

export interface Mover {
  series: Series;
  delta: number;
  tone: ChangeTone;
}

export type MoverBasis = "yoy" | "mom";

/**
 * The value a month is compared with: the same month last year, or the previous month (January: last December).
 * @param s - The series.
 * @param index - The month, 0 for January.
 * @param basis - Year over year or month over month.
 * @returns The figure to compare with.
 */
function baseline(s: Series, index: number, basis: MoverBasis): number {
  const f = monthFigures(s, index);
  return basis === "yoy" ? f.sameMonthLastYear : f.previousMonth;
}

/**
 * Every category that changed vs. the chosen baseline, biggest change first.
 * @param categories - The categories' series; not changed.
 * @param index - The month, 0 for January.
 * @param basis - What to compare with.
 * @returns The categories that changed. The size counts, not the direction.
 */
export function biggestMovers(categories: Series[], index: number, basis: MoverBasis = "yoy"): Mover[] {
  return categories
    .map((series) => {
      const delta = series.this_year_cents[index] - baseline(series, index, basis);
      return { series, delta, tone: changeTone(delta, series.is_saving) };
    })
    .filter((m) => m.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/**
 * Year-to-date averages per month (this year, last year, rounded) and the highest month so far.
 * @param s - The series.
 * @param index - The last month to include, 0 for January.
 * @returns The averages over the same months of both years, and the highest month's index and
 *   figure (the earliest on a tie).
 */
export function yearStats(s: Series, index: number) {
  const f = monthFigures(s, index);
  const n = index + 1;
  let high = 0;
  for (let i = 1; i < n; i++) if (s.this_year_cents[i] > s.this_year_cents[high]) high = i;
  return { average: Math.round(f.ytd / n), lastAverage: Math.round(f.ytdLastYear / n), highIndex: high, highValue: s.this_year_cents[high] };
}

/**
 * The month a year opens on: the current month in the current year, else December.
 * @param year - The year shown.
 * @param today - `YYYY-MM-DD`.
 * @returns The month, 0 for January.
 */
export function defaultMonthIndex(year: number, today: string): number {
  return Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) - 1 : 11;
}
