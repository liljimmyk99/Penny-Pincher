import type { SearchEntry } from "../../api";
import { formatShortDate } from "../../lib/dates";

/**
 * What the row is called to assistive tech: "expense Corner Coffee, 15 Mar".
 * @param e - The entry.
 * @returns Its kind, its merchant or source, and its date.
 */
export function entryLabel(e: SearchEntry): string {
  const who = e.type === "income" ? (e.income_source_name ?? "income") : (e.merchant?.name ?? "expense");
  return `${e.type === "income" ? "income" : e.amount_cents != null && e.amount_cents < 0 ? "refund" : "expense"} ${who}, ${formatShortDate(e.date)}`;
}


/**
 * The toast after an undo or redo. A redone delete's `restored` counts the entries deleted again.
 * @param kind - Which of the two was done.
 * @param isDelete - Whether the batch was a delete rather than an edit.
 * @param r - The server's counts. Skipped entries were deleted since.
 * @returns The message.
 */
export function undoRedoMessage(
  kind: "undo" | "redo",
  isDelete: boolean,
  r: { restored: number; skipped: number },
): string {
  const done = `${kind === "undo" ? "Undid" : "Redid"} the ${isDelete ? "delete" : "edit"}`;
  const verb = isDelete && kind === "redo" ? "deleted" : "restored";
  const skipped = r.skipped > 0 ? `, ${r.skipped} skipped` : "";
  return `${done}: ${r.restored} ${r.restored === 1 ? "entry" : "entries"} ${verb}${skipped}`;
}
