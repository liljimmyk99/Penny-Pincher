import { useState } from "react";
import { Link } from "react-router";
import { usePreferences, type Schemas } from "../../api";
import { ChangeBadge } from "@/components/ChangeBadge";
import { LabelBars } from "@/components/LabelBars";
import { SectionCard } from "@/components/SectionCard";
import { Segmented } from "@/components/Segmented";
import { formatCents } from "../../lib/money";
import { monthName } from "../../lib/dates";
import { percentOfIncome } from "./summary";

/**
 * One label's spending in the month (root AGENTS.md §6.18); the first label by default.
 * @param props - The month (`YYYY-MM`), every label's figures and the month's total spending.
 * @returns The card, or nothing without labels.
 */
export function LabelCard({ month, labels, spent }: { month: string; labels: Schemas["MonthLabel"][]; spent: number }) {
  const [chosen, setChosen] = useState<string>();
  const compare = usePreferences().data?.compare_last_month !== false;
  const label = labels.find((l) => l.label_id === chosen) ?? labels[0];
  if (!label) return null;
  return (
    <SectionCard
      title="Labelled spending"
      description={`What you marked in ${monthName(month)}. Refunds of a labelled expense lower it.`}
      action={
        labels.length > 1 && (
          <Segmented
            label="Label"
            value={label.label_id}
            options={labels.map((l) => ({ value: l.label_id, label: l.name }))}
            onChange={setChosen}
          />
        )
      }
    >
      <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm font-medium">{label.name}</span>
        <span className="text-[26px] font-bold tabular-nums">{formatCents(label.total_cents)}</span>
        <span className="text-[13px] text-muted-foreground">
          {percentOfIncome(label.total_cents, spent)} of spending
          {compare && (
            <>
              {" · "}
              <ChangeBadge current={label.total_cents} previous={label.previous_month_total_cents} />
            </>
          )}
        </span>
      </p>
      {label.categories.length === 0 ? (
        <p className="mt-3 mb-0 text-muted-foreground">
          Nothing marked “{label.name}” this month. <Link to={`/transactions?month=${month}`}>Review transactions</Link>
        </p>
      ) : (
        <>
          <div className="mt-3">
            <LabelBars rows={label.categories} label={`${label.name} by category`} />
          </div>
          <p className="mt-3 mb-0">
            <Link to={`/transactions?month=${month}&label=${label.label_id}`}>View these transactions</Link>
          </p>
        </>
      )}
    </SectionCard>
  );
}
