import { Download } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/FormField";
import { ErrorAlert } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorMessage, useExportData, type ExportFormat } from "../../../api";
import { toast } from "../../../lib/toast";
import { cn } from "@/lib/utils";

const FORMATS: { value: ExportFormat; label: string; name: string; hint: string }[] = [
  { value: "csv", label: "CSV", name: "CSV", hint: "Any spreadsheet app" },
  { value: "xlsx", label: "Excel", name: "Excel", hint: "Expenses + Income tabs" },
];

const ALL = "all";
const CUSTOM = "custom";

/**
 * "All time", this year and the two before it, or a custom range.
 * @param today - The date that decides which years are offered.
 * @returns The select's options.
 */
function rangeOptions(today = new Date()) {
  const year = today.getFullYear();
  return [
    { value: ALL, label: "All time" },
    ...[year, year - 1, year - 2].map((y) => ({ value: String(y), label: String(y) })),
    { value: CUSTOM, label: "Custom range…" },
  ];
}

/**
 * Settings › Data › Export (root §6.13, #258): CSV (a zip of expenses.csv and
 * income.csv) or Excel, for all time, a year or a custom range. Amounts are
 * integer cents plus a column in the user's formats (Preferences).
 * @returns The card.
 */
export function ExportCard() {
  const exporter = useExportData();
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [range, setRange] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const custom = range === CUSTOM;
  const badRange = custom && from !== "" && to !== "" && from > to;
  const chosen = FORMATS.find((f) => f.value === format) ?? FORMATS[0];

  /**
   * The chosen range as dates.
   * @returns Both ends inclusive, `YYYY-MM-DD`. Nothing for all time; an empty end of a custom
   *   range is open.
   */
  function bounds(): { from?: string; to?: string } {
    if (range === ALL) return {};
    if (custom) return { from, to };
    return { from: `${range}-01-01`, to: `${range}-12-31` };
  }

  return (
    <SectionCard title="Export" description="Every expense and income entry, one row each." className="min-w-0 flex-[1_1_320px]">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (badRange) return;
          exporter.mutate({ format, ...bounds() }, { onSuccess: (name) => toast(`Downloaded ${name}`) });
        }}
      >
        <div role="radiogroup" aria-label="Export format" className="grid grid-cols-2 gap-2.5">
          {FORMATS.map((f) => {
            const on = f.value === format;
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setFormat(f.value)}
                onKeyDown={(e) => {
                  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                    e.preventDefault();
                    const next = FORMATS[(FORMATS.indexOf(f) + 1) % FORMATS.length];
                    setFormat(next.value);
                    (e.currentTarget.parentElement?.querySelector(`[data-format="${next.value}"]`) as HTMLElement | null)?.focus();
                  }
                }}
                data-format={f.value}
                className={cn(
                  "flex min-h-16 cursor-pointer flex-col items-start justify-center gap-0.5 rounded-lg border border-input bg-card px-3.5 py-2.5 text-left font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35",
                  on && "border-primary bg-primary/15",
                )}
              >
                {f.label}
                <span className="text-[13px] font-normal text-muted-foreground">{f.hint}</span>
              </button>
            );
          })}
        </div>

        <FormField label="Range">
          {(control) => (
            <Select value={range} onValueChange={setRange}>
              <SelectTrigger {...control} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rangeOptions().map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>

        {custom && (
          <div className="flex flex-wrap gap-4">
            <FormField label="From" className="w-auto min-w-[160px] flex-1" invalid={badRange}>
              {(control) => <Input {...control} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
            </FormField>
            <FormField label="To" className="w-auto min-w-[160px] flex-1" invalid={badRange}>
              {(control) => <Input {...control} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
            </FormField>
          </div>
        )}
        <p className="m-0 text-[13px] text-muted-foreground">
          Amounts are integer cents, plus a column in the formats you chose in Preferences.
        </p>

        {badRange && <ErrorAlert>“From” must be on or before “To”.</ErrorAlert>}
        {exporter.isError && <ErrorAlert>{errorMessage(exporter.error)}</ErrorAlert>}

        <Button type="submit" className="self-start" disabled={exporter.isPending || badRange}>
          <Download aria-hidden="true" />
          {exporter.isPending ? "Preparing…" : `Export ${chosen.name}`}
        </Button>
      </form>
    </SectionCard>
  );
}
