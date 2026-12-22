import { TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatCents } from "../../lib/money";
import { barSegments, percentOfIncome } from "./summary";

/**
 * The Left over hero (#336): the figure, a split bar (Saving / other spending /
 * left over) and "$X spent of $Y net income · N% left". Left over is never
 * moved to Saving automatically. An overspent month turns red, says "Overspent"
 * and ends the bar with the part beyond net income.
 * @param props - The month's figures in integer cents. `spent` includes `saving`; `empty` greys the
 *   figure out.
 * @returns The card.
 */
export function LeftOverHero({
  leftOver,
  spent,
  saving,
  net,
  empty,
}: {
  leftOver: number;
  spent: number;
  saving: number;
  net: number;
  empty: boolean;
}) {
  const seg = barSegments(saving, spent, leftOver);
  const overspent = leftOver < 0;
  const outcome = overspent ? `${formatCents(-leftOver)} over` : `${percentOfIncome(leftOver, net)} left`;
  const line = `${formatCents(spent)} spent of ${formatCents(net)} net income · ${outcome}`;
  const tail = overspent ? `over income ${Math.round(seg.over)}%` : `left over ${Math.round(seg.left)}%`;
  return (
    <Card data-slot="left-over-hero" className={cn("gap-3 px-5 py-5", overspent && "border-danger-alert-line")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="m-0 text-[13px] font-semibold text-muted-foreground">Left over</p>
        {overspent && (
          <p className="m-0 flex items-center gap-1 text-[13px] font-semibold text-danger-alert-line">
            <TriangleAlert aria-hidden="true" className="size-4" />
            Overspent
          </p>
        )}
      </div>
      <p className={cn("m-0 text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums max-md:text-3xl", empty && "text-muted-foreground", overspent && "text-danger-alert-line")}>
        {formatCents(leftOver)}
      </p>
      <div role="img" aria-label={`Saving ${Math.round(seg.saving)}%, other spending ${Math.round(seg.other)}%, ${tail}`} className="flex h-3 overflow-hidden rounded-full bg-secondary">
        <span style={{ width: `${seg.saving}%`, background: "var(--saving-bar)" }} />
        <span style={{ width: `${seg.other}%`, background: "var(--spent)" }} />
        <span className="bg-foreground/30" style={{ width: `${seg.left}%` }} />
        <span style={{ width: `${seg.over}%`, background: "var(--danger-alert-line)" }} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[13px] text-muted-foreground">{line}</p>
        {!overspent && <p className="m-0 text-xs text-muted-foreground">Left over isn’t moved to Saving automatically.</p>}
      </div>
    </Card>
  );
}
