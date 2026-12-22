import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatCents } from "../../lib/money";
import { barSegments, percentOfIncome } from "./summary";

/**
 * The Left over hero (#336): the figure, a split bar (Saving / other spending /
 * left over) and "$X spent of $Y net income · N% left". Left over is never
 * moved to Saving automatically.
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
  const line = `${formatCents(spent)} spent of ${formatCents(net)} net income · ${percentOfIncome(leftOver, net)} left`;
  return (
    <Card data-slot="left-over-hero" className="gap-3 px-5 py-5">
      <p className="m-0 text-[13px] font-semibold text-muted-foreground">Left over</p>
      <p className={cn("m-0 text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums max-md:text-3xl", empty && "text-muted-foreground")}>
        {formatCents(leftOver)}
      </p>
      <div role="img" aria-label={`Saving ${Math.round(seg.saving)}%, other spending ${Math.round(seg.other)}%, left over ${Math.round(seg.left)}%`} className="flex h-3 overflow-hidden rounded-full bg-secondary">
        <span style={{ width: `${seg.saving}%`, background: "var(--saving-bar)" }} />
        <span style={{ width: `${seg.other}%`, background: "var(--spent)" }} />
        <span className="bg-foreground/30" style={{ width: `${seg.left}%` }} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[13px] text-muted-foreground">{line}</p>
        <p className="m-0 text-xs text-muted-foreground">Left over isn’t moved to Saving automatically.</p>
      </div>
    </Card>
  );
}
