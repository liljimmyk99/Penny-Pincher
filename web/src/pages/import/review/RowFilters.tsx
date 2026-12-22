import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Segmented } from "@/components/Segmented";
import { monthName } from "../../../lib/dates";
import type { ImportRowFilter, Schemas } from "../../../api";
import type { ReviewView } from "./helpers";

const ALL = "all";
type Sheet = Schemas["ImportSheet"];

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * Sheet, year, month, status and search for the review list. Search is debounced.
 * @param props - The filters and view in effect, the file's years, and what to do with new ones.
 * @returns The controls.
 */
export function RowFilters({
  filter,
  view,
  years,
  onChange,
  onView,
}: {
  filter: ImportRowFilter;
  view: ReviewView;
  years: readonly number[];
  onChange: (next: ImportRowFilter) => void;
  onView: (view: ReviewView) => void;
}) {
  const [text, setText] = useState(filter.q ?? "");
  useEffect(() => {
    const t = setTimeout(() => {
      const q = text.trim() || undefined;
      if (q !== filter.q) onChange({ ...filter, q });
    }, 250);
    return () => clearTimeout(t);
  }, [text, filter, onChange]);

  /**
   * Changes some of the filters.
   * @param patch - The filters to change; undefined removes one.
   */
  const set = (patch: Partial<ImportRowFilter>) => onChange({ ...filter, ...patch });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented<ReviewView>
        label="Show"
        value={view}
        options={[
          { value: "all", label: "All" },
          { value: "problem", label: "Needs attention" },
          { value: "duplicates", label: "Possible duplicates" },
          { value: "edited", label: "Edited" },
          { value: "skipped", label: "Skipped" },
        ]}
        onChange={onView}
      />
      <Segmented<Sheet | typeof ALL>
        label="Sheet"
        value={filter.sheet ?? ALL}
        options={[
          { value: ALL, label: "All" },
          { value: "expenses", label: "Expenses" },
          { value: "income", label: "Income" },
        ]}
        onChange={(v) => set({ sheet: v === ALL ? undefined : v })}
      />
      <Select value={filter.year ? String(filter.year) : ALL} onValueChange={(v) => set({ year: v === ALL ? undefined : Number(v) })}>
        <SelectTrigger aria-label="Year" className="w-[120px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All years</SelectItem>
          {years.map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filter.month ? String(filter.month) : ALL} onValueChange={(v) => set({ month: v === ALL ? undefined : Number(v) })}>
        <SelectTrigger aria-label="Month" className="w-[140px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All months</SelectItem>
          {MONTHS.map((m) => (
            <SelectItem key={m} value={String(m)}>
              {monthName(`2000-${String(m).padStart(2, "0")}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="search"
        aria-label="Search rows"
        placeholder="Search merchant, category, note"
        className="w-[240px]"
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </div>
  );
}
