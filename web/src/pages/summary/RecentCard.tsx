import { Link } from "react-router";
import { LoadError } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { StatusLine } from "@/components/StatusLine";
import { UnconfirmedBadge } from "@/components/UnconfirmedBadge";
import { Badge } from "@/components/ui/badge";
import { errorMessage, useCategories, useMonthExpenses, usePreferences } from "../../api";
import { formatShortDate } from "../../lib/dates";
import { formatCents } from "../../lib/money";

const LIMIT = 5;

/**
 * The month's latest entries (newest first), with refund and "Unconfirmed" badges and a link to Transactions.
 * It lists up to five expenses and refunds; income isn't included.
 * @param props - The month, `YYYY-MM`.
 * @returns The card.
 */
export function RecentCard({ month }: { month: string }) {
  const expenses = useMonthExpenses(month);
  const categories = useCategories();
  const flag = usePreferences().data?.show_unconfirmed !== false;
  const names = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
  const recent = [...(expenses.data ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIMIT);

  let body;
  if (expenses.isPending) body = <StatusLine>Loading recent entries…</StatusLine>;
  else if (expenses.isError)
    body = <LoadError message={`Couldn’t load recent entries. ${errorMessage(expenses.error)}`} onRetry={() => void expenses.refetch()} />;
  else if (recent.length === 0) body = <StatusLine>No expenses yet this month.</StatusLine>;
  else
    body = (
      <ul aria-label="Recent entries" className="m-0 flex list-none flex-col p-0">
        {recent.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 border-t border-border py-2 first:border-t-0">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{e.merchant.name}</span>
              <span className="text-[13px] text-muted-foreground">
                {formatShortDate(e.date)} · {names.get(e.category_id) ?? "—"}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {e.type === "refund" && <Badge variant="refund">Refund</Badge>}
              {flag && !e.confirmed && <UnconfirmedBadge />}
              <span className={e.type === "refund" ? "font-semibold text-refund-text tabular-nums" : "font-semibold tabular-nums"}>
                {formatCents(e.amount_cents)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <SectionCard
      title="Recent"
      action={
        <Link to={`/transactions?month=${month}`} className="text-[13px] text-link hover:text-link-hover">
          View all
        </Link>
      }
    >
      {body}
    </SectionCard>
  );
}
