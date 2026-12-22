import { formatPercent } from "./format";

/**
 * Tax rate is derived, never stored (root AGENTS.md §5):
 * (gross taxable − net) ÷ gross taxable. Null when gross taxable is 0.
 * @param grossTaxableCents - Gross taxable income in integer cents.
 * @param netCents - Net income in integer cents.
 * @returns A fraction of one (0.234 is 23.4%), or null when gross taxable is 0 or less.
 */
export function taxRate(grossTaxableCents: number, netCents: number): number | null {
  if (grossTaxableCents <= 0) return null;
  return (grossTaxableCents - netCents) / grossTaxableCents;
}

/**
 * "23.4%" (or "23,4%"), or "—" when there is no rate to show.
 * @param grossTaxableCents - Gross taxable income in integer cents.
 * @param netCents - Net income in integer cents.
 * @returns The rate with one decimal, in the user's number format.
 */
export function formatTaxRate(grossTaxableCents: number, netCents: number): string {
  const rate = taxRate(grossTaxableCents, netCents);
  if (rate === null) return "—";
  return formatPercent(rate, 1);
}
