import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { MoneyInput } from "@/components/MoneyInput";
import { useCategories, useIncomeSources, type SearchFilter } from "../../api";
import { monthName } from "../../lib/dates";
import { centsToInput, parseCents } from "../../lib/money";
import { hasFilters } from "./filters";

const ANY = "__any__";
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The filter row (type chips, year, month, category or source, amount range, refunds only). */
export function SearchFilters({ filter, onChange }: { filter: SearchFilter; onChange: (next: SearchFilter) => void }) {
  const categories = useCategories();
  const sources = useIncomeSources();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 12 }, (_, i) => thisYear - i);
  if (filter.year && !years.includes(filter.year)) years.push(filter.year);
  const set = (patch: Partial<SearchFilter>) => {
    const next = { ...filter, ...patch };
    for (const k of Object.keys(next) as (keyof SearchFilter)[]) if (next[k] === undefined || next[k] === false) delete next[k];
    onChange(next);
  };
  // Amount boxes keep what the user typed; the URL gets the cents once it parses.
  const [min, setMin] = useState(filter.min_amount_cents != null ? centsToInput(filter.min_amount_cents) : "");
  const [max, setMax] = useState(filter.max_amount_cents != null ? centsToInput(filter.max_amount_cents) : "");
  const cents = (text: string) => {
    if (!text.trim()) return undefined;
    const c = parseCents(text);
    return c !== null && c >= 0 ? c : undefined;
  };

  return (
    <div role="group" aria-label="Search filters" className="flex flex-wrap items-end gap-3">
      <div role="group" aria-label="Type" className="flex gap-2">
        <Toggle variant="outline" pressed={filter.type === "expense"} onPressedChange={(on) => set({ type: on ? "expense" : undefined })}>
          Expenses
        </Toggle>
        <Toggle variant="outline" pressed={filter.type === "income"} onPressedChange={(on) => set({ type: on ? "income" : undefined })}>
          Income
        </Toggle>
        <Toggle variant="outline" pressed={filter.refunds_only === true} onPressedChange={(on) => set({ refunds_only: on })}>
          Refunds only
        </Toggle>
      </div>
      <Select value={filter.year ? String(filter.year) : ANY} onValueChange={(v) => set({ year: v === ANY ? undefined : Number(v) })}>
        <SelectTrigger aria-label="Year" className="w-[110px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Any year</SelectItem>
          {years.sort((a, b) => b - a).map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filter.month ? String(filter.month) : ANY} onValueChange={(v) => set({ month: v === ANY ? undefined : Number(v) })}>
        <SelectTrigger aria-label="Month" className="w-[130px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Any month</SelectItem>
          {MONTHS.map((m) => (
            <SelectItem key={m} value={String(m)}>
              {monthName(`2000-${String(m).padStart(2, "0")}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filter.category_id ?? ANY} onValueChange={(v) => set({ category_id: v === ANY ? undefined : v })}>
        <SelectTrigger aria-label="Category" className="w-[160px]">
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
      <Select value={filter.source_id ?? ANY} onValueChange={(v) => set({ source_id: v === ANY ? undefined : v })}>
        <SelectTrigger aria-label="Income source" className="w-[160px]">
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
      <div className="flex gap-3">
        <MoneyInput
          aria-label="Minimum amount"
          placeholder="Min"
          className="w-[120px]"
          value={min}
          onValueChange={(t) => {
            setMin(t);
            set({ min_amount_cents: cents(t) });
          }}
        />
        <MoneyInput
          aria-label="Maximum amount"
          placeholder="Max"
          className="w-[120px]"
          value={max}
          onValueChange={(t) => {
            setMax(t);
            set({ max_amount_cents: cents(t) });
          }}
        />
      </div>
      {hasFilters(filter) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setMin("");
            setMax("");
            onChange(filter.q ? { q: filter.q } : {});
          }}
        >
          <X aria-hidden="true" />
          Clear filters
        </Button>
      )}
    </div>
  );
}
