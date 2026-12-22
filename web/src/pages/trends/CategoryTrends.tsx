import { useState } from "react";
import { errorMessage, useCategoryCounts, useCategoryTrends, type Schemas } from "../../api";
import { useIsMobile } from "../../hooks/use-mobile";
import { formatCount } from "../../lib/format";
import { DivergingBars, type DivergingBar } from "../../charts/DivergingBars";
import { PairedBars } from "../../charts/PairedBars";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ChangeBadge, ChangeText } from "@/components/ChangeBadge";
import { LoadError } from "@/components/LoadError";
import { LoadingSection } from "@/components/LoadingSection";
import { SectionCard } from "@/components/SectionCard";
import { LabelSelect } from "@/components/LabelControls";
import { Segmented } from "@/components/Segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatTile, TileRow } from "@/components/StatTile";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { changeWords, describeChange } from "../../lib/change";
import { showSavingBadge } from "../../charts/rowNames";
import { monthName, todayISO } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { biggestMovers, defaultMonthIndex, monthFigures, yearStats, type MoverBasis, type Series } from "./trendChange";

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MONTHS = Array.from({ length: 12 }, (_, i) => monthName(`2000-${String(i + 1).padStart(2, "0")}`));
const ALL = "all";

type Trends = Schemas["CategoryTrends"];
type Measure = "amount" | "count";
const MEASURES = [{ value: "amount", label: "Amount" }, { value: "count", label: "Count" }] as const;
const BASES = [{ value: "yoy", label: "Year over year" }, { value: "mom", label: "Month over month" }] as const;

/**
 * Trends → By category (web/AGENTS.md "Trends").
 * @returns The measure and year controls above the charts, or a loading or error state.
 */
export function CategoryTrends() {
  const today = todayISO();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [chosenMeasure, setMeasure] = useState<Measure>("amount");
  const [labelId, setLabelId] = useState<string>();
  // Counts come from custom trends, which can't filter by label.
  const measure = labelId ? "amount" : chosenMeasure;
  const [selected, setSelected] = useState<string>(ALL);
  const [index, setIndex] = useState(() => defaultMonthIndex(year, today));
  const [basis, setBasis] = useState<MoverBasis>("yoy");
  const trends = useCategoryTrends(year, labelId);
  const counts = useCategoryCounts(year, trends.data?.categories, measure === "count");
  /**
   * Opens another year on its default month, with all spending.
   * @param y - The year.
   */
  const changeYear = (y: number) => {
    setYear(y);
    setIndex(defaultMonthIndex(y, today));
    setSelected(ALL);
  };

  const yearSwitcher = (
    <div role="group" aria-label="Year" className="flex items-center gap-2">
      <Button variant="outline" size="icon" aria-label={`Previous year, ${year - 1}`} disabled={year <= MIN_YEAR} onClick={() => changeYear(year - 1)}>
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span className="min-w-14 text-center font-semibold tabular-nums" aria-live="polite">{year}</span>
      <Button variant="outline" size="icon" aria-label={`Next year, ${year + 1}`} disabled={year >= MAX_YEAR} onClick={() => changeYear(year + 1)}>
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  );

  let body;
  if (trends.isPending || (measure === "count" && counts.isPending)) body = <LoadingSection label={String(year)} rows={4} />;
  else if (trends.isError)
    body = <LoadError message={`Couldn’t load category trends. ${errorMessage(trends.error)}`} onRetry={() => void trends.refetch()} />;
  else if (measure === "count" && !counts.data)
    body = <LoadError message={`Couldn’t load transaction counts. ${errorMessage(counts.error)}`} onRetry={counts.refetch} />;
  else
    body = (
      <Body
        data={measure === "count" ? counts.data! : trends.data}
        categories={trends.data.categories}
        today={today}
        measure={measure}
        view={{ selected, setSelected, index, setIndex, basis, setBasis }}
      />
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!labelId && <Segmented label="Measure" value={measure} options={MEASURES} onChange={setMeasure} />}
          <LabelSelect value={labelId} onChange={setLabelId} className="w-[180px]" />
        </div>
        {yearSwitcher}
      </div>
      {body}
    </div>
  );
}

interface View {
  selected: string;
  setSelected: (v: string | ((s: string) => string)) => void;
  index: number;
  setIndex: (i: number) => void;
  basis: MoverBasis;
  setBasis: (b: MoverBasis) => void;
}

/**
 * A loaded year: the category select, the tiles, the two charts and the monthly table.
 * @param props - The figures (in cents, or transaction counts for the "count" measure), the
 *   categories to choose from, today as `YYYY-MM-DD`, the measure, and the view state kept by the
 *   parent.
 * @returns The sections.
 */
function Body({ data, categories, today, measure, view }: { data: Trends; categories: Series[]; today: string; measure: Measure; view: View }) {
  const { selected, setSelected, index, setIndex, basis, setBasis } = view;
  const isCount = measure === "count";
  const unit = isCount ? "count" : "cents";
  /**
   * A figure as text in the current measure.
   * @param v - Integer cents, or a number of transactions.
   * @returns The amount or count.
   */
  const fmt = (v: number) => (isCount ? formatCount(v) : formatCents(v));
  const noun = isCount ? "Transactions" : "Spend";
  const mobile = useIsMobile();

  const series: Series = selected === ALL ? data.all_spending : (data.categories.find((c) => c.category_id === selected) ?? data.all_spending);
  const f = monthFigures(series, index);
  const st = yearStats(series, index);
  const month = MONTHS[index];
  const saving = series.is_saving;

  // Phones show the six months ending at the selected one (#339).
  const first = mobile ? Math.max(0, index - 5) : 0;
  const groups = MONTHS.map((m, i) => ({
    id: String(i),
    label: m.slice(0, 3),
    a: series.this_year_cents[i],
    b: series.last_year_cents[i],
    // Starts with the visible label ("Jan"), so the name contains it (WCAG 2.5.3, #179).
    name: `${m.slice(0, 3)}: ${data.year} ${fmt(series.this_year_cents[i])}, ${data.year - 1} ${fmt(series.last_year_cents[i])}`,
  })).slice(first, mobile ? first + 6 : 12);

  const movers = biggestMovers(data.categories, index, basis);
  const against = basis === "yoy" ? `${month} ${data.year - 1}` : index === 0 ? `last December` : MONTHS[index - 1];
  const moverRows: DivergingBar[] = movers.map((m) => {
    const base = basis === "yoy" ? m.series.last_year_cents[index] : monthFigures(m.series, index).previousMonth;
    const c = describeChange(m.series.this_year_cents[index], base, m.series.is_saving, unit);
    const words = changeWords(m.series.this_year_cents[index], base, m.series.is_saving, unit).replace("last month", against);
    return {
      id: m.series.category_id ?? m.series.name,
      label: m.series.name,
      delta: m.delta,
      tone: m.tone,
      saving: m.series.is_saving,
      change: <ChangeText tone={c.tone} text={`${c.arrow} ${c.amount}`} />,
      name: `${m.series.name}${showSavingBadge({ label: m.series.name, saving: m.series.is_saving }) ? ", Saving" : ""}, ${words}. Chart this category`,
    };
  });

  return (
    <>
      <div className="flex max-w-xs flex-col gap-1.5">
        <label htmlFor="trend-category" className="text-sm font-medium">Category</label>
        <Select value={selected} onValueChange={setSelected}>
          <SelectTrigger id="trend-category" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All spending</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.category_id as string} value={c.category_id as string}>
                {c.name}
                {showSavingBadge({ label: c.name, saving: c.is_saving }) ? " · Saving" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <TileRow label={`${series.name}, ${month} ${data.year}`}>
        <StatTile
          label={`${month} ${isCount ? "transactions" : "spend"}`}
          value={fmt(f.spend)}
          sub={<ChangeBadge current={f.spend} previous={f.sameMonthLastYear} saving={saving} unit={unit} suffix={`vs. ${month} ${data.year - 1}`} />}
        />
        <StatTile label="Average per month" value={fmt(st.average)} sub={`${data.year} to ${month}`} />
        <StatTile
          label="vs. last year per month"
          value={fmt(st.lastAverage)}
          sub={<ChangeBadge current={st.average} previous={st.lastAverage} saving={saving} unit={unit} suffix={`vs. ${data.year - 1}`} />}
        />
        <StatTile label="Highest month" value={fmt(st.highValue)} sub={`${MONTHS[st.highIndex]} ${data.year}`} />
      </TileRow>

      <div className="grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard title={`${data.year} vs. ${data.year - 1}`} description={`${series.name} per month${mobile ? ", last 6 months" : ""}. Select a month to compare it.`}>
          <PairedBars
            groups={groups}
            aName={String(data.year)}
            bName={String(data.year - 1)}
            variant="years"
            selectedId={String(index)}
            onSelect={(id) => setIndex(Number(id))}
            label={`${series.name} per month, ${data.year} and ${data.year - 1}`}
            summary={`${series.name}: ${data.year} year to date ${fmt(f.ytd)}, ${data.year - 1} ${fmt(f.ytdLastYear)}.`}
          />
        </SectionCard>

        <SectionCard
          title="Biggest movers"
          description={`Change in ${month} vs. ${against}. Select a category to chart it.`}
          action={<Segmented label="Compare with" value={basis} options={BASES} onChange={setBasis} />}
        >
          {moverRows.length === 0 ? (
            <p className="m-0 text-muted-foreground">No category changed in {month}.</p>
          ) : (
            <DivergingBars
              rows={moverRows}
              selectedId={selected}
              onSelect={(id) => setSelected((s) => (s === id ? ALL : id))}
              label={`Biggest movers, ${month} ${data.year} vs. ${against}`}
            />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Month by month" description={`${series.name}. January compares with last December.`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Month</TableHead>
              <TableHead scope="col" numeric>{noun}</TableHead>
              <TableHead scope="col" numeric>vs. previous month</TableHead>
              <TableHead scope="col" numeric>{data.year - 1}</TableHead>
              <TableHead scope="col" numeric>vs. {data.year - 1}</TableHead>
              <TableHead scope="col" numeric>Year to date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {MONTHS.map((m, i) => {
              const r = monthFigures(series, i);
              const future = data.year === Number(today.slice(0, 4)) && i > Number(today.slice(5, 7)) - 1;
              const dash = <span aria-label="none">—</span>;
              return (
                <TableRow
                  key={m}
                  data-future={future || undefined}
                  data-selected={i === index || undefined}
                  className={cn("cursor-pointer", future && "text-muted-foreground", i === index && "bg-selected hover:bg-selected")}
                  onClick={() => setIndex(i)}
                >
                  <TableHead scope="row" className="text-inherit">{m}</TableHead>
                  <TableCell numeric>{future ? dash : fmt(r.spend)}</TableCell>
                  <TableCell numeric>{future ? dash : <ChangeBadge current={r.spend} previous={r.previousMonth} saving={saving} unit={unit} />}</TableCell>
                  <TableCell numeric>{fmt(r.sameMonthLastYear)}</TableCell>
                  <TableCell numeric>{future ? dash : <ChangeBadge current={r.spend} previous={r.sameMonthLastYear} saving={saving} unit={unit} suffix={`vs. ${m} ${data.year - 1}`} />}</TableCell>
                  <TableCell numeric>{future ? dash : fmt(r.ytd)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </SectionCard>
    </>
  );
}
