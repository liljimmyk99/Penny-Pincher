import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { monthName } from "../../lib/dates";

const ANY = "__any__";
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
/**
 * A month's full name.
 * @param m - The month, 1 to 12.
 * @returns For example "March".
 */
const name = (m: number) => monthName(`2000-${String(m).padStart(2, "0")}`);

/**
 * "Any time", "2026", "December 2026" or "December, any year".
 * @param year - The year, if one is chosen.
 * @param month - The month, 1 to 12, if one is chosen.
 * @returns The label.
 */
function periodLabel(year?: number, month?: number): string {
  if (year && month) return `${name(month)} ${year}`;
  if (year) return String(year);
  if (month) return `${name(month)}, any year`;
  return "Any time";
}

/**
 * One control for the search's year and month: a year, then optionally one of its months.
 * @param props - The chosen year and month (1 to 12), and `onChange`, which gets both; undefined
 *   means any.
 * @returns The button and its popover. It lists the last 12 years, plus the chosen one if it is
 *   older.
 */
export function PeriodPicker({
  year,
  month,
  onChange,
}: {
  year?: number;
  month?: number;
  onChange: (next: { year?: number; month?: number }) => void;
}) {
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 12 }, (_, i) => thisYear - i);
  if (year && !years.includes(year)) years.push(year);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-label={`Period: ${periodLabel(year, month)}`}>
          <CalendarIcon aria-hidden="true" />
          {periodLabel(year, month)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex flex-col gap-3">
        <Select value={year ? String(year) : ANY} onValueChange={(v) => onChange({ year: v === ANY ? undefined : Number(v), month })}>
          <SelectTrigger aria-label="Year" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any year</SelectItem>
            {years
              .sort((a, b) => b - a)
              .map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <div role="group" aria-label="Month" className="grid grid-cols-4 gap-1">
          {MONTHS.map((m) => (
            <Button
              key={m}
              type="button"
              size="sm"
              variant={m === month ? "default" : "ghost"}
              aria-label={name(m)}
              aria-pressed={m === month}
              onClick={() => onChange({ year, month: m === month ? undefined : m })}
            >
              {name(m).slice(0, 3)}
            </Button>
          ))}
        </div>
        <div className="flex justify-between">
          <Button type="button" size="sm" variant="ghost" disabled={!month} onClick={() => onChange({ year })}>
            All months
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!year && !month} onClick={() => onChange({})}>
            Any time
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
