import { SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/MoneyInput";
import { LabelSelect } from "@/components/LabelControls";
import { useCategories, useIncomeSources, useLabels, type SearchFilter } from "../../api";
import { centsToInput, formatCents, parseCents } from "../../lib/money";
import { hasFilters, withType } from "./filters";
import { PeriodPicker } from "./PeriodPicker";

const ANY = "__any__";

/**
 * The period, a Filters button for the rest, and a removable chip per active filter.
 * Category and Refunds only are offered on Transactions, Source on Incomes, so no pair can contradict.
 * @param props - The filters in effect and what to do with new ones.
 * @returns The controls and the chips.
 */
export function SearchFilters({ filter, onChange }: { filter: SearchFilter; onChange: (next: SearchFilter) => void }) {
  const categories = useCategories();
  const sources = useIncomeSources();
  const labels = useLabels();
  /**
   * Changes some of the filters. An undefined or false one is removed.
   * @param patch - The filters to change.
   */
  const set = (patch: Partial<SearchFilter>) => {
    const next = { ...filter, ...patch };
    for (const k of Object.keys(next) as (keyof SearchFilter)[]) if (next[k] === undefined || next[k] === false) delete next[k];
    onChange(next);
  };
  // Amount boxes keep what the user typed; the URL gets the cents once it parses.
  const [min, setMin] = useState(filter.min_amount_cents != null ? centsToInput(filter.min_amount_cents) : "");
  const [max, setMax] = useState(filter.max_amount_cents != null ? centsToInput(filter.max_amount_cents) : "");
  /**
   * Reads an amount box.
   * @param text - The typed text.
   * @returns Integer cents, or undefined when it is empty, negative or not an amount.
   */
  const cents = (text: string) => {
    if (!text.trim()) return undefined;
    const c = parseCents(text);
    return c !== null && c >= 0 ? c : undefined;
  };

  const category = (categories.data ?? []).find((c) => c.id === filter.category_id);
  const source = (sources.data ?? []).find((s) => s.id === filter.source_id);
  const { min_amount_cents: lo, max_amount_cents: hi } = filter;
  const chips: { label: string; clear: () => void }[] = [];
  if (filter.category_id) chips.push({ label: category?.name ?? "Category", clear: () => set({ category_id: undefined }) });
  if (filter.label_id)
    chips.push({ label: labels.data?.find((l) => l.id === filter.label_id)?.name ?? "Label", clear: () => set({ label_id: undefined }) });
  if (filter.source_id) chips.push({ label: source?.name ?? "Source", clear: () => set({ source_id: undefined }) });
  if (filter.refunds_only) chips.push({ label: "Refunds only", clear: () => set({ refunds_only: undefined }) });
  if (lo != null || hi != null)
    chips.push({
      label: lo != null && hi != null ? `${formatCents(lo)}–${formatCents(hi)}` : lo != null ? `${formatCents(lo)} or more` : `Up to ${formatCents(hi!)}`,
      clear: () => {
        setMin("");
        setMax("");
        set({ min_amount_cents: undefined, max_amount_cents: undefined });
      },
    });

  return (
    <div role="group" aria-label="Search filters" className="flex flex-wrap items-center gap-2">
      <PeriodPicker year={filter.year} month={filter.month} onChange={({ year, month }) => set({ year, month })} />
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline">
            <SlidersHorizontal aria-hidden="true" />
            Filters
            {chips.length > 0 && <span className="text-muted-foreground tabular-nums">{chips.length}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-80 flex-col gap-4">
          {filter.type === "expense" && (
            <>
              <Select value={filter.category_id ?? ANY} onValueChange={(v) => set({ category_id: v === ANY ? undefined : v })}>
                <SelectTrigger aria-label="Category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any category</SelectItem>
                  {(categories.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <LabelSelect value={filter.label_id} onChange={(label_id) => set({ label_id })} className="w-full" />
              <div className="flex items-center gap-2">
                <Checkbox id="search-refunds-only" checked={filter.refunds_only === true} onCheckedChange={(on) => set({ refunds_only: on === true })} />
                <Label htmlFor="search-refunds-only">Refunds only</Label>
              </div>
            </>
          )}
          {filter.type === "income" && (
            <Select value={filter.source_id ?? ANY} onValueChange={(v) => set({ source_id: v === ANY ? undefined : v })}>
              <SelectTrigger aria-label="Income source" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any source</SelectItem>
                {(sources.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {!filter.type && <p className="m-0 text-sm text-muted-foreground">Pick Transactions to filter by category, or Incomes by source.</p>}
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-medium">Amount</legend>
            <div className="flex gap-2">
              <MoneyInput
                aria-label="Minimum amount"
                placeholder="Min"
                value={min}
                onValueChange={(t) => {
                  setMin(t);
                  set({ min_amount_cents: cents(t) });
                }}
              />
              <MoneyInput
                aria-label="Maximum amount"
                placeholder="Max"
                value={max}
                onValueChange={(t) => {
                  setMax(t);
                  set({ max_amount_cents: cents(t) });
                }}
              />
            </div>
          </fieldset>
        </PopoverContent>
      </Popover>
      {chips.map((c) => (
        <Button key={c.label} type="button" size="sm" variant="secondary" aria-label={`Remove filter ${c.label}`} onClick={c.clear}>
          {c.label}
          <X aria-hidden="true" />
        </Button>
      ))}
      {hasFilters(filter) && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setMin("");
            setMax("");
            onChange(withType(filter.q ? { q: filter.q } : {}, filter.type));
          }}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}
