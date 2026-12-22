import type { Schemas } from "../../api";

/**
 * Display-only sums for the Transactions screen, in integer cents. Refunds are
 * negative, so they lower their own category in the month they are logged
 * (root AGENTS.md §5). Nothing here is stored.
 */

export interface CategoryTotal {
  category: Schemas["Category"];
  totalCents: number;
  /** Expenses and refunds in the category this month. */
  count: number;
}

/**
 * One row per category with entries this month, in the user's category order.
 * @param expenses - The month's expenses and refunds.
 * @param categories - The user's categories. An entry in an unlisted one isn't counted.
 * @returns The rows, in integer cents.
 */
export function categoryTotals(expenses: Schemas["Expense"][], categories: Schemas["Category"][]): CategoryTotal[] {
  const sums = new Map<string, { totalCents: number; count: number }>();
  for (const e of expenses) {
    const t = sums.get(e.category_id) ?? { totalCents: 0, count: 0 };
    sums.set(e.category_id, { totalCents: t.totalCents + e.amount_cents, count: t.count + 1 });
  }
  return categories.flatMap((category) => {
    const t = sums.get(category.id);
    return t ? [{ category, ...t }] : [];
  });
}

/**
 * Adds up amounts.
 * @param values - Integer cents; refunds are negative.
 * @returns The sum; 0 when there are none.
 */
export function sumCents(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0);
}

export interface IncomeTotals {
  grossCents: number;
  taxableCents: number;
  netCents: number;
}

/**
 * Adds up income entries' three figures.
 * @param entries - The entries.
 * @returns The totals in integer cents.
 */
export function incomeTotals(entries: Schemas["IncomeEntry"][]): IncomeTotals {
  return {
    grossCents: sumCents(entries.map((e) => e.gross_cents)),
    taxableCents: sumCents(entries.map((e) => e.gross_taxable_cents)),
    netCents: sumCents(entries.map((e) => e.net_cents)),
  };
}

/**
 * Case-insensitive match on the merchant name or the note. An empty query matches everything.
 * @param expense - The expense or refund.
 * @param query - The filter text; spaces around it are ignored.
 * @returns True when it matches.
 */
export function matchesSearch(expense: Schemas["Expense"], query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return (
    expense.merchant.name.toLocaleLowerCase().includes(q) || (expense.note ?? "").toLocaleLowerCase().includes(q)
  );
}

/**
 * Case-insensitive match on the source name or the note. An empty query matches everything.
 * @param entry - The income entry.
 * @param sourceName - Its source's name.
 * @param query - The filter text; spaces around it are ignored.
 * @returns True when it matches.
 */
export function matchesIncomeSearch(entry: Schemas["IncomeEntry"], sourceName: string, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return sourceName.toLocaleLowerCase().includes(q) || (entry.note ?? "").toLocaleLowerCase().includes(q);
}
