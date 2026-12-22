import { useState } from "react";
import { PeriodBars } from "../../charts/PeriodBars";
import { LabelBars } from "@/components/LabelBars";
import { SectionCard } from "@/components/SectionCard";
import { Segmented } from "@/components/Segmented";
import { formatCents } from "../../lib/money";
import { monthName } from "../../lib/dates";
import type { Yearly } from "./yearly";

/**
 * One label's year (root AGENTS.md §6.18): the total, a bar per month and the categories.
 * @param props - The year's summary.
 * @returns The card, or nothing when the year has nothing labelled.
 */
export function LabelSection({ data }: { data: Yearly }) {
  const [chosen, setChosen] = useState<string>();
  const used = data.labels.filter((l) => l.categories.length > 0);
  const label = used.find((l) => l.label_id === chosen) ?? used[0];
  if (!label) return null;
  return (
    <SectionCard
      title="Labelled spending"
      description={`${label.name}: ${formatCents(label.total_cents)} in ${data.year}.`}
      action={
        used.length > 1 && (
          <Segmented label="Label" value={label.label_id} options={used.map((l) => ({ value: l.label_id, label: l.name }))} onChange={setChosen} />
        )
      }
    >
      <div className="flex flex-col gap-4">
        <PeriodBars
          label={`${label.name} per month`}
          summary={`${data.year}: ${label.name} ${formatCents(label.total_cents)}.`}
          bars={data.months.map((m, i) => ({
            id: m.month,
            label: monthName(m.month).slice(0, 3),
            value: label.month_cents[i],
            name: `${monthName(m.month).slice(0, 3)}: ${formatCents(label.month_cents[i])}`,
          }))}
        />
        <LabelBars rows={label.categories} label={`${label.name} by category, ${data.year}`} />
      </div>
    </SectionCard>
  );
}
