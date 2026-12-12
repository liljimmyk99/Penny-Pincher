import type { SearchEntry } from "../../api";
import { formatShortDate } from "../../lib/dates";

/** What the row is called to assistive tech: "expense Corner Coffee, 15 Mar". */
export function entryLabel(e: SearchEntry): string {
  const who = e.type === "income" ? (e.income_source_name ?? "income") : (e.merchant?.name ?? "expense");
  return `${e.type === "income" ? "income" : e.amount_cents != null && e.amount_cents < 0 ? "refund" : "expense"} ${who}, ${formatShortDate(e.date)}`;
}

