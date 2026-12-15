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

/** One row per category with entries this month, in the user's category order. */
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

export function sumCents(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0);
}

export interface IncomeTotals {
  grossCents: number;
  taxableCents: number;
  netCents: number;
}

export function incomeTotals(entries: Schemas["IncomeEntry"][]): IncomeTotals {
  return {
    grossCents: sumCents(entries.map((e) => e.gross_cents)),
    taxableCents: sumCents(entries.map((e) => e.gross_taxable_cents)),
    netCents: sumCents(entries.map((e) => e.net_cents)),
  };
}

/** Case-insensitive match on the merchant name or the note. An empty query matches everything. */
export function matchesSearch(expense: Schemas["Expense"], query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return (
    expense.merchant.name.toLocaleLowerCase().includes(q) || (expense.note ?? "").toLocaleLowerCase().includes(q)
  );
}

export type Sort = "newest" | "oldest" | "amount";
export const asSort = (v: string | null): Sort => (v === "oldest" || v === "amount" ? v : "newest");

/** A sorted copy. "amount" is largest first (refunds, being negative, last); ties keep the API's order. */
export function sortEntries<T extends { date: string }>(items: T[], sort: Sort, cents: (item: T) => number): T[] {
  const by = {
    newest: (a: T, b: T) => b.date.localeCompare(a.date),
    oldest: (a: T, b: T) => a.date.localeCompare(b.date),
    amount: (a: T, b: T) => cents(b) - cents(a),
  }[sort];
  return [...items].sort(by);
}

/** Case-insensitive match on the source name or the note. An empty query matches everything. */
export function matchesIncomeSearch(entry: Schemas["IncomeEntry"], sourceName: string, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return true;
  return sourceName.toLocaleLowerCase().includes(q) || (entry.note ?? "").toLocaleLowerCase().includes(q);
}
