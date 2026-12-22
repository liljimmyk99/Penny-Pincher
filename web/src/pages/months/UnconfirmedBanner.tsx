import { useState } from "react";
import { Link } from "react-router";
import {
  errorMessage,
  useMonthExpenses,
  useMonthIncome,
  useMonthMutations,
  useTemplateApplies,
} from "../../api";
import { Check, Undo2 } from "lucide-react";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { monthName } from "../../lib/dates";
import { toast } from "../../lib/toast";
import { cn } from "@/lib/utils";
import { plural, undoableApply, unconfirmedCount } from "./preview";
import { requestUndo } from "./UndoApplyHost";

/**
 * The orange banner shown while a month has unconfirmed template copies
 * (web/AGENTS.md "Transactions" and "Empty states → New month"): the count,
 * "Confirm all as-is", Undo for the latest apply that still has something to
 * remove or restore, and (outside Transactions) "Review in Transactions".
 * Once every entry is confirmed it renders nothing, unless a replace can still
 * be undone: then only that Undo stays.
 * @param props - The month, `YYYY-MM`, and whether to link to its Transactions.
 * @returns The banner, or null. It is also null until the month's entries have loaded.
 */
export function UnconfirmedBanner({
  month,
  showReview = false,
}: {
  month: string;
  /** Link to the month's Transactions (for Summary; Transactions is the review itself). */
  showReview?: boolean;
}) {
  const expenses = useMonthExpenses(month);
  const income = useMonthIncome(month);
  const applies = useTemplateApplies(month);
  const { confirmAll } = useMonthMutations();
  const [error, setError] = useState<string | null>(null);

  if (!expenses.data || !income.data) return null;
  const n = unconfirmedCount(expenses.data, income.data);
  const undoable = undoableApply(applies.data ?? []);
  if (n === 0 && !undoable?.restorable) return null;
  const busy = confirmAll.isPending;
  const from = undoable?.template_name ? ` from “${undoable.template_name}”` : " from a template";

  /** Confirms every unconfirmed entry in the month and says how many in a toast. */
  async function confirm() {
    setError(null);
    try {
      const r = await confirmAll.mutateAsync(month);
      toast(`Confirmed ${plural(r.confirmed_expense_count + r.confirmed_income_entry_count, "item", "items")} in ${monthName(month)}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <section
      data-slot="unconfirmed-banner"
      aria-label={n > 0 ? "Unconfirmed items" : "Replaced month"}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-solid px-4 py-3",
        n > 0 ? "border-unconfirmed-pill bg-unconfirmed-tint text-unconfirmed-text" : "border-border bg-card",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {n > 0 && <span aria-hidden="true" className="size-2.5 flex-none rounded-full bg-brand" />}
          <p className="m-0 text-sm">
            {n > 0 ? (
              <>
                <strong className="font-semibold">
                  {plural(n, "item", "items")} {undoable ? `copied${from}` : "unconfirmed"}
                </strong>
                {undoable ? " · unconfirmed until you check each one." : " · check each one, or confirm them all as-is."}
              </>
            ) : (
              `This month was replaced${from}. Undo brings back the entries it deleted.`
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {showReview && n > 0 && (
            <Button asChild variant="outline">
              <Link to={`/transactions?month=${month}`}>Review in Transactions</Link>
            </Button>
          )}
          {n > 0 && (
            <Button type="button" disabled={busy} onClick={() => void confirm()}>
              <Check aria-hidden="true" />
              {confirmAll.isPending ? "Confirming…" : "Confirm all as-is"}
            </Button>
          )}
          {undoable && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              aria-label={`Undo copying ${undoable.template_name ?? "the template"}`}
              onClick={() => requestUndo(undoable)}
            >
              <Undo2 aria-hidden="true" />
              Undo
            </Button>
          )}
        </div>
      </div>
      {error && <LoadError message={error} />}
    </section>
  );
}
