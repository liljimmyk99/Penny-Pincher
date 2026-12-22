import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { errorMessage, useCategoryTrends, useYearlySummary } from "../../api";
import { DivergingBars } from "../../charts/DivergingBars";
import { PairedBars } from "../../charts/PairedBars";
import { RankedBars, type RankedBar } from "../../charts/RankedBars";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { LoadError } from "../../components/LoadError";
import { SectionCard } from "../../components/SectionCard";
import { StatTile } from "../../components/StatTile";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { monthName, todayISO } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { categoryColor } from "../summary/summary";
import { showSavingBadge } from "../../charts/rowNames";
import { Page } from "../Page";
import { MonthDetailDialog } from "./MonthDetailDialog";
import { LabelSection } from "./LabelSection";
import { averageCents, rankedAverages, type Yearly } from "./yearly";

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/**
 * The year in the address (`?year=`), defaulting to the current year.
 * @returns The year, and a function that opens another one. A year outside 2000–2100 counts as
 *   missing.
 */
function useYearParam(): [number, (year: number) => void] {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get("year"));
  const year =
    Number.isInteger(requested) && requested >= MIN_YEAR && requested <= MAX_YEAR
      ? requested
      : Number(todayISO().slice(0, 4));
  return [year, (next) => setParams((p) => { p.set("year", String(next)); return p; })];
}

/**
 * The year at a glance (web/AGENTS.md "Yearly").
 * @returns The page.
 */
export function YearlyPage() {
  const [year, setYear] = useYearParam();
  const summary = useYearlySummary(year);

  let body;
  if (summary.isPending) body = <p className="m-0 text-muted-foreground">Loading {year}…</p>;
  else if (summary.isError)
    body = <LoadError message={`Couldn’t load the yearly summary. ${errorMessage(summary.error)}`} onRetry={() => void summary.refetch()} />;
  else body = <YearlyBody key={year} data={summary.data} />;

  return (
    <Page
      title="Yearly"
      actions={
        <div role="group" aria-label="Year" className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1">
          <Button
            variant="ghost"
            size="icon"
            data-shortcut="prev-year"
            aria-label={`Previous year, ${year - 1}`}
            disabled={year <= MIN_YEAR}
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <span className="min-w-[140px] text-center text-[15px] font-semibold tabular-nums" aria-live="polite">{year}</span>
          <Button
            variant="ghost"
            size="icon"
            data-shortcut="next-year"
            aria-label={`Next year, ${year + 1}`}
            disabled={year >= MAX_YEAR}
            onClick={() => setYear(year + 1)}
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        </div>
      }
    >
      {body}
    </Page>
  );
}

/**
 * A loaded year: the averages, the charts and the tables. Averages divide by the months with
 * entries.
 * @param props - The year's summary.
 * @returns The sections.
 */
function YearlyBody({ data }: { data: Yearly }) {
  const { totals, average_month_count: n } = data;
  const empty = n === 0;
  /**
   * A tile's colour, grey in a year without entries.
   * @param t - The colour otherwise.
   * @returns The tone.
   */
  const tone = (t: "income" | "saving" | "default") => (empty ? "muted" : t);

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-4" role="group" aria-label={`${data.year} monthly averages`}>
          <StatTile label="Income per month" value={formatCents(averageCents(totals.net_cents, n))} tone={tone("income")} sub={`Net · ${formatCents(totals.net_cents)} in ${data.year}`} />
          <StatTile label="Spent per month" value={formatCents(averageCents(totals.spent_cents, n))} tone={tone("default")} sub={`${formatCents(totals.spent_cents)} in ${data.year}, ${formatCents(totals.saving_cents)} of it saved`} />
          <StatTile label="Left over per month" value={formatCents(averageCents(totals.left_over_cents, n))} tone={tone("default")} sub={`${formatCents(totals.left_over_cents)} in ${data.year}`} />
        </div>
        <p className="m-0 text-[13px] text-muted-foreground">Averages use months with entries.</p>
      </div>

      {empty && (
        <p className="m-0 text-muted-foreground">
          Nothing logged in {data.year} yet. <Link to="/add">Add entries</Link> to see the year take shape.
        </p>
      )}

      <IncomeVsSpent data={data} />
      {!empty && <LeftOverByMonth data={data} />}
      <CategoryAverages data={data} />
      <LabelSection data={data} />
      <MonthTable data={data} />
      <CategoryTotals data={data} />
    </>
  );
}

/**
 * A month's name in three letters.
 * @param month - `YYYY-MM`.
 * @returns For example "Mar".
 */
const shortMonth = (month: string) => monthName(month).slice(0, 3);

/**
 * Net income and spending per month as paired bars. Selecting a month opens its summary.
 * @param props - The year's summary.
 * @returns The card.
 */
function IncomeVsSpent({ data }: { data: Yearly }) {
  const navigate = useNavigate();
  const groups = data.months.map((m) => ({
    id: m.month,
    label: shortMonth(m.month),
    a: m.net_cents,
    b: m.spent_cents,
    // Starts with the visible label ("Jan"), so the name contains it (WCAG 2.5.3, #179).
    name: `${shortMonth(m.month)}: net income ${formatCents(m.net_cents)}, spent ${formatCents(m.spent_cents)}. Open ${monthName(m.month)} summary`,
  }));
  return (
    <SectionCard flush id="yearly-pairs-h" title="Income vs. spent" description="Net income and spending per month. Select a month to open its summary.">
      <PairedBars
        groups={groups}
        aName="Net income"
        bName="Spent"
        label="Net income and spent per month"
        summary={`${data.year}: net income ${formatCents(data.totals.net_cents)}, spent ${formatCents(data.totals.spent_cents)}.`}
        onSelect={(month) => void navigate(`/summary?month=${month}`)}
      />
    </SectionCard>
  );
}

/**
 * What each month with entries left over, as bars around a zero line, so overspent months stand
 * out. Selecting a month opens its summary.
 * @param props - The year's summary.
 * @returns The card.
 */
function LeftOverByMonth({ data }: { data: Yearly }) {
  const navigate = useNavigate();
  const rows = data.months
    .filter((m) => m.has_entries)
    .map((m) => {
      const over = m.left_over_cents < 0;
      const text = over ? `${formatCents(-m.left_over_cents)} over` : formatCents(m.left_over_cents);
      return {
        id: m.month,
        label: shortMonth(m.month),
        delta: m.left_over_cents,
        tone: over ? ("over" as const) : ("left" as const),
        change: <span className={cn("font-semibold tabular-nums", over && "text-danger-alert-line")}>{text}</span>,
        name: `${shortMonth(m.month)}: ${over ? text : `${text} left over`}. Open ${monthName(m.month)} summary`,
      };
    });
  return (
    <SectionCard flush id="yearly-left-h" title="Left over by month" description="Net income minus spending. Select a month to open its summary.">
      <DivergingBars rows={rows} onSelect={(month) => void navigate(`/summary?month=${month}`)} label="Left over per month" />
    </SectionCard>
  );
}

/**
 * Each category's monthly average as ranked bars. Selecting one only highlights it.
 * @param props - The year's summary.
 * @returns The card.
 */
function CategoryAverages({ data }: { data: Yearly }) {
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const ranked = rankedAverages(data.categories);
  const rows: RankedBar[] = ranked.map((c) => ({
    id: c.category_id,
    label: c.name,
    cents: c.monthly_average_cents,
    amount: formatCents(c.monthly_average_cents),
    color: categoryColor(c),
    saving: c.is_saving,
    detail: `${formatCents(c.total_cents)} for the year`,
  }));
  return (
    <SectionCard flush
      id="yearly-cats-h"
      title="Monthly average by category"
      description={
        <>
          Averaged over the {data.average_month_count} {data.average_month_count === 1 ? "month" : "months"} with entries.
          Saving is counted in Spent.
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="m-0 px-6 text-muted-foreground">No spending logged in {data.year}.</p>
      ) : (
        <RankedBars
          rows={rows}
          // "$16,170.00 for the year" on one line (#179).
          detailWidth="170px"
          highlightedId={highlighted}
          onToggle={(id) => setHighlighted((h) => (h === id ? null : id))}
          label="Monthly average spending by category"
        />
      )}
    </SectionCard>
  );
}

/**
 * The month-by-month table with its totals and averages. Selecting a month opens it read-only.
 * @param props - The year's summary.
 * @returns The card.
 */
function MonthTable({ data }: { data: Yearly }) {
  const [open, setOpen] = useState<string | null>(null);
  const n = data.average_month_count;
  const { totals } = data;
  /**
   * An amount, or a dash for a month without entries.
   * @param cents - Integer cents.
   * @param has - Whether the month has entries.
   * @returns The cell's content.
   */
  const cell = (cents: number, has: boolean) => (has ? formatCents(cents) : <span aria-label="none">—</span>);
  return (
    <SectionCard flush id="yearly-table-h" title="Month by month" description="Select a month to see it in detail, read-only.">
      <Table aria-labelledby="yearly-table-h">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="pl-6">Month</TableHead>
            <TableHead scope="col" numeric className="max-md:hidden">Net income</TableHead>
            <TableHead scope="col" numeric>Spent</TableHead>
            <TableHead scope="col" numeric className="pr-6">Left over</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.months.map((m) => (
            // The month's button is the control for the keyboard and assistive tech; its click bubbles to
            // the row, which is the larger mouse target. The dialog is read-only.
            <TableRow
              key={m.month}
              data-quiet={m.has_entries ? undefined : true}
              className={cn("cursor-pointer", !m.has_entries && "text-muted-foreground")}
              onClick={() => setOpen(m.month)}
            >
              <TableHead scope="row" className="pl-6 font-bold text-foreground">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="min-h-6 cursor-pointer bg-transparent p-0 text-left font-inherit text-inherit focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {monthName(m.month)}
                </button>
              </TableHead>
              <TableCell numeric className="text-income max-md:hidden">{cell(m.net_cents, m.has_entries)}</TableCell>
              <TableCell numeric>{cell(m.spent_cents, m.has_entries)}</TableCell>
              <TableCell numeric className="pr-6">{cell(m.left_over_cents, m.has_entries)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter className="font-bold">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="row" className="pl-6 text-foreground">Total</TableHead>
            <TableCell numeric className="text-income max-md:hidden">{formatCents(totals.net_cents)}</TableCell>
            <TableCell numeric>{formatCents(totals.spent_cents)}</TableCell>
            <TableCell numeric className="pr-6">{formatCents(totals.left_over_cents)}</TableCell>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="row" className="pl-6 text-foreground">Monthly average</TableHead>
            <TableCell numeric className="text-income max-md:hidden">{formatCents(averageCents(totals.net_cents, n))}</TableCell>
            <TableCell numeric>{formatCents(averageCents(totals.spent_cents, n))}</TableCell>
            <TableCell numeric className="pr-6">{formatCents(averageCents(totals.left_over_cents, n))}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      {open && <MonthDetailDialog month={open} onClose={() => setOpen(null)} />}
    </SectionCard>
  );
}

/**
 * Spending per category: the year, then each month (from the by-category trends), with Total spent.
 * @param props - The year's summary.
 * @returns The card. The month columns show "…" until the trends have loaded.
 */
function CategoryTotals({ data }: { data: Yearly }) {
  const trends = useCategoryTrends(data.year);
  const months = data.months.map((m) => shortMonth(m.month));
  const byId = new Map(trends.data?.categories.map((c) => [c.category_id, c.this_year_cents]));
  /**
   * A month's amount in the table.
   * @param cents - Integer cents, or undefined while loading.
   * @returns The amount, "—" for 0, or "…".
   */
  const monthCell = (cents: number | undefined) => (cents === undefined ? "…" : cents === 0 ? <span aria-label="none">—</span> : formatCents(cents));
  return (
    <SectionCard flush id="yearly-totals-h" title="Category totals" description="Spending per category for the year and for each month. Saving is counted in Spent.">
      <Table aria-labelledby="yearly-totals-h" className="min-w-[960px]" container={{ tabIndex: 0, role: "region", "aria-label": "Category totals, scrolls sideways" }}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="pl-6">Category</TableHead>
            <TableHead scope="col" numeric>Year</TableHead>
            {months.map((m) => (
              <TableHead key={m} scope="col" numeric>{m}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.categories.map((c) => (
            <TableRow key={c.category_id} className="hover:bg-transparent">
              <TableHead scope="row" className="pl-6 text-foreground">
                {c.name} {showSavingBadge({ label: c.name, saving: c.is_saving }) && <Badge variant="saving">Saving</Badge>}
              </TableHead>
              <TableCell numeric className="font-semibold">{formatCents(c.total_cents)}</TableCell>
              {months.map((m, i) => (
                <TableCell key={m} numeric>{monthCell(byId.get(c.category_id)?.[i])}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter className="font-bold">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="row" className="pl-6 text-foreground">Total spent</TableHead>
            <TableCell numeric>{formatCents(data.totals.spent_cents)}</TableCell>
            {data.months.map((m) => (
              <TableCell key={m.month} numeric>{monthCell(m.spent_cents)}</TableCell>
            ))}
          </TableRow>
        </TableFooter>
      </Table>
    </SectionCard>
  );
}
