import { useState, type ReactNode } from "react";
import { formatCount } from "../../lib/format";
import { Link } from "react-router";
import { useIsMobile } from "@/hooks/use-mobile";
import { Plus } from "lucide-react";
import { errorMessage, useMonthlySummary, usePreferences, type Schemas } from "../../api";
import { Donut } from "../../charts/Donut";
import { RankedBars, type RankedBar } from "../../charts/RankedBars";
import { rankedBarName, showSavingBadge } from "../../charts/rowNames";
import { ChangeBadge } from "@/components/ChangeBadge";
import { LoadingSection } from "@/components/LoadingSection";
import { MonthSwitcher } from "../../components/MonthSwitcher";
import { SectionCard } from "@/components/SectionCard";
import { Segmented } from "@/components/Segmented";
import { StatTile, TileRow } from "@/components/StatTile";
import { LoadError } from "@/components/LoadError";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMonth, monthName, monthOf, todayISO } from "../../lib/dates";
import { changeWords } from "../../lib/change";
import { formatCents } from "../../lib/money";
import { formatTaxRate } from "../../lib/taxRate";
import { useMonthParam } from "../../lib/useMonthParam";
import { cn } from "@/lib/utils";
import { NewMonthOffer } from "../months/NewMonthOffer";
import { UnconfirmedBanner } from "../months/UnconfirmedBanner";
import { Page } from "../Page";
import { IncomeDialog } from "./IncomeDialog";
import { categoryColor, donutSlices, percentOfIncome, rankedCategories } from "./summary";
import { Welcome } from "./Welcome";
import { LabelCard } from "./LabelCard";
import { LeftOverHero } from "./LeftOverHero";
import { RecentCard } from "./RecentCard";

type Summary = Schemas["MonthlySummary"];
type View = "bars" | "donut";

const VIEWS = [
  { value: "bars", label: "Bars" },
  { value: "donut", label: "Donut" },
] as const;

const count = { format: formatCount };
/**
 * A count with the right noun.
 * @param n - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other number.
 * @returns For example "3 entries".
 */
const plural = (n: number, one: string, many: string) => `${count.format(n)} ${n === 1 ? one : many}`;

/**
 * The landing screen: the current month at a glance (web/AGENTS.md "Summary"
 * and "Empty states"). The month is in the address (`?month=`), like Add
 * entries and Transactions.
 * @returns The page.
 */
export function SummaryPage() {
  const [month, setMonth] = useMonthParam({ landing: true });
  const incomeView = usePreferences().data?.income_view ?? "net";
  const summary = useMonthlySummary(month);
  // Months the user chose to start blank (this visit only; it's not data).
  const [blank, setBlank] = useState<ReadonlySet<string>>(() => new Set());

  let body;
  if (summary.isPending) body = (
      <LoadingSection label={monthName(month)} className="gap-4">
        <Skeleton className="h-40 w-full rounded-xl" />
        <div className="grid grid-cols-3 gap-4 max-md:grid-cols-2">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl max-md:hidden" />
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </LoadingSection>
    );
  else if (summary.isError)
    body = (
      <LoadError message={`Couldn’t load the summary. ${errorMessage(summary.error)}`} onRetry={() => void summary.refetch()} />
    );
  else
    body = (
      <>
        {summary.data.is_empty && month === monthOf(todayISO()) && <Welcome hasEntries={false} />}
        <UnconfirmedBanner month={month} showReview />
        {summary.data.is_empty && !blank.has(month) && (
          <NewMonthOffer
            key={month}
            month={month}
            onStartBlank={() => setBlank((b) => new Set(b).add(month))}
          />
        )}
        <SummaryBody
          key={month}
          month={month}
          data={summary.data}
          view={incomeView}
          onOfferTemplate={() =>
            setBlank((b) => {
              const next = new Set(b);
              next.delete(month);
              return next;
            })
          }
        />
      </>
    );

  return (
    <Page
      title="Summary"
      actions={
        <>
          <MonthSwitcher month={month} onChange={setMonth} />
          <Button variant="outline" asChild>
            <Link to={`/add?month=${month}`}>
              <Plus aria-hidden="true" />
              Add entries
            </Link>
          </Button>
        </>
      }
    >
      {body}
    </Page>
  );
}

type IncomeView = Schemas["IncomeView"];

/** Which income figure the first tile and the income table lead with (Settings › Preferences, #256). */
const INCOME_TILE: Record<IncomeView, { label: string; cents: (t: Schemas["IncomeTotals"]) => number }> = {
  gross: { label: "Gross income", cents: (t) => t.gross_cents },
  taxable: { label: "Taxable income", cents: (t) => t.gross_taxable_cents },
  net: { label: "Net income", cents: (t) => t.net_cents },
};

/**
 * A loaded month: the Left over figure, the tiles, income, spending and recent entries. An empty
 * month shows ways to start instead of the sections.
 * @param props - The month (`YYYY-MM`), its summary, the income figure to lead with, and what
 *   "Apply a template" does.
 * @returns The sections.
 */
function SummaryBody({ month, data, view, onOfferTemplate }: { month: string; data: Summary; view: IncomeView; onOfferTemplate: () => void }) {
  const { income, spending } = data;
  const tile = INCOME_TILE[view];
  const empty = data.is_empty;
  const [openSource, setOpenSource] = useState<string | null>(null);
  const source = income.sources.find((s) => s.income_source_id === openSource);
  const previousSaving = spending.categories.filter((c) => c.is_saving).reduce((t, c) => t + c.previous_month_total_cents, 0);

  return (
    <>
      <LeftOverHero
        leftOver={data.left_over_cents}
        spent={spending.total_cents}
        saving={spending.saving_cents}
        net={income.combined.net_cents}
        empty={empty}
      />

      <TileRow label={`${formatMonth(month)} totals`}>
        <StatTile
          label={tile.label}
          value={formatCents(tile.cents(income.combined))}
          tone={empty ? "muted" : "income"}
          sub={plural(income.combined.entry_count, "entry", "entries")}
        />
        <StatTile
          label="Spent"
          value={formatCents(spending.total_cents)}
          tone={empty ? "muted" : "default"}
          sub={<ChangeBadge current={spending.total_cents} previous={spending.previous_month_total_cents} />}
        />
        <StatTile
          label="Saved this month"
          value={formatCents(spending.saving_cents)}
          tone={empty ? "muted" : "saving"}
          sub={
            <>
              {percentOfIncome(spending.saving_cents, income.combined.net_cents)} of net income · already in Spent ·{" "}
              <ChangeBadge current={spending.saving_cents} previous={previousSaving} saving />
            </>
          }
        />
      </TileRow>

      {empty ? (
        <SectionCard title={`Nothing logged for ${monthName(month)} yet`}>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={onOfferTemplate}>
              Apply a template
            </Button>
            <Button asChild>
              <Link to={`/add?month=${month}`}>
                <Plus aria-hidden="true" />
                Add entry
              </Link>
            </Button>
          </div>
        </SectionCard>
      ) : (
        <>
          <IncomeSection month={month} data={data} view={view} onOpen={setOpenSource} />
          <SpendingPanel month={month} data={data} />
          <LabelCard month={month} labels={data.labels} spent={spending.total_cents} />
        </>
      )}

      {!empty && <RecentCard month={month} />}

      {source && (
        <IncomeDialog
          month={month}
          source={source}
          combined={income.combined}
          onClose={() => setOpenSource(null)}
        />
      )}
    </>
  );
}

/**
 * A dashed panel for a section with nothing logged yet, with a link to add some.
 * @param props - The text, and the link's address and label.
 * @returns The panel.
 */
function EmptyPanel({ children, to, action }: { children: ReactNode; to: string; action: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border-2 border-dashed border-input p-5 text-muted-foreground">
      <p className="m-0">{children}</p>
      <Button asChild variant="outline">
        <Link to={to}>
          <Plus aria-hidden="true" />
          {action}
        </Link>
      </Button>
    </div>
  );
}

const rowButton =
  "w-full cursor-pointer rounded-md border-0 bg-transparent px-2 text-left text-foreground [font:inherit] hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:outline-none";

type IncomeTotals = Schemas["IncomeTotals"];

/** The §6.10 income rows: gross, gross taxable, net and the derived tax rate (blank when gross taxable is 0). */
const INCOME_ROWS: { label: string; view?: IncomeView; value: (t: IncomeTotals) => string }[] = [
  { label: "Gross", view: "gross", value: (t) => formatCents(t.gross_cents) },
  { label: "Gross taxable", view: "taxable", value: (t) => formatCents(t.gross_taxable_cents) },
  { label: "Net", view: "net", value: (t) => formatCents(t.net_cents) },
  { label: "Tax rate", value: (t) => formatTaxRate(t.gross_taxable_cents, t.net_cents) },
];

/** The chosen income view's row stands out in the income colour. */
const chosenRow = "font-semibold text-income";

/**
 * Income per source as the V2 canvas draws it: one column per source with
 * entries, then "All sources combined", and rows Gross / Gross taxable / Net /
 * Tax rate (root AGENTS.md §6.10). A source's header opens its entries (§6.4).
 * @param props - The month (`YYYY-MM`), its summary, the income figure to highlight, and what
 *   selecting a source does with its id.
 * @returns The card. Sources without entries are left out.
 */
function IncomeSection({
  month,
  data,
  view,
  onOpen,
}: {
  month: string;
  data: Summary;
  view: IncomeView;
  onOpen: (id: string) => void;
}) {
  const { sources, combined } = data.income;
  const used = sources.filter((s) => s.entry_count > 0);
  if (used.length === 0)
    return (
      <SectionCard title="Income">
        <EmptyPanel to={`/add?month=${month}`} action="Add income">
          No income logged in {monthName(month)}. Add paychecks and one-off jobs to see where your money comes from.
        </EmptyPanel>
      </SectionCard>
    );
  return (
    <SectionCard
      flush
      id="summary-income-h"
      title="Income"
      description="Select a source to see its entries."
    >
      {/* Phone: the sources' buttons wrap on one line, and each figure lists them by name below it;
          the combined column is what stays last in each group (#320). */}
      <Table
        aria-labelledby="summary-income-h"
        className={cn(
          "min-w-[420px] max-md:block max-md:min-w-0 max-md:[&_thead]:block max-md:[&_tbody]:block",
          "max-md:[&_thead_tr]:flex max-md:[&_thead_tr]:flex-wrap max-md:[&_thead_tr]:justify-start max-md:[&_thead_tr]:gap-2 max-md:[&_thead_tr]:px-3 max-md:[&_thead_tr>*:first-child]:hidden max-md:[&_thead_tr>*:last-child]:hidden",
          "max-md:[&_tbody_tr]:block max-md:[&_tbody_tr]:px-5 max-md:[&_tbody_tr]:py-2 max-md:[&_tbody_tr>*]:flex max-md:[&_tbody_tr>*]:h-auto max-md:[&_tbody_tr>*]:justify-between max-md:[&_tbody_tr>*]:gap-3 max-md:[&_tbody_tr>*]:px-0 max-md:[&_tbody_tr>*]:py-0.5 max-md:[&_tbody_tr>*]:whitespace-normal max-md:[&_td]:before:content-[attr(data-label)]",
        )}
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="pl-6">
              <span className="sr-only">Figure</span>
            </TableHead>
            {used.map((s) => (
              <TableHead key={s.income_source_id} scope="col" numeric className="h-auto py-1">
                <button
                  type="button"
                  className={cn(rowButton, "inline-flex min-h-11 w-auto flex-col items-end justify-center py-1 text-right")}
                  aria-haspopup="dialog"
                  aria-label={`${s.name}, ${plural(s.entry_count, "entry", "entries")}`}
                  onClick={() => onOpen(s.income_source_id)}
                >
                  <span className="font-semibold">{s.name}</span>{" "}
                  <span className="text-xs font-normal text-muted-foreground">{plural(s.entry_count, "entry", "entries")}</span>
                </button>
              </TableHead>
            ))}
            <TableHead scope="col" numeric className="pr-6 text-foreground">
              All sources combined
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {INCOME_ROWS.map((row) => {
            const rowClass = row.view === view ? chosenRow : undefined;
            return (
              <TableRow key={row.label} className="hover:bg-transparent" data-chosen={row.view === view || undefined}>
                <TableHead scope="row" className="pl-6 text-foreground">{row.label}</TableHead>
                {used.map((s) => (
                  <TableCell key={s.income_source_id} numeric data-label={s.name} className={cn("px-4", rowClass)}>
                    {row.value(s)}
                  </TableCell>
                ))}
                <TableCell numeric data-label="All sources combined" className={cn("pr-6 font-semibold", rowClass)}>{row.value(combined)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </SectionCard>
  );
}

/**
 * Spending by category as ranked bars or a donut. Selecting a category only highlights it. A phone
 * starts with the top five.
 * @param props - The month (`YYYY-MM`) and its summary.
 * @returns The card.
 */
function SpendingPanel({ month, data }: { month: string; data: Summary }) {
  const [view, setView] = useState<View>("bars");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const { spending } = data;
  const compare = usePreferences().data?.compare_last_month !== false;
  const net = data.income.combined.net_cents;
  const ranked = rankedCategories(spending.categories);
  /**
   * Highlights a category, or clears it when it already is.
   * @param id - The category's id.
   */
  const toggle = (id: string) => setHighlighted((h) => (h === id ? null : id));

  const mobile = useIsMobile();
  const [all, setAll] = useState(false);
  const capped = mobile && !all && ranked.length > 5;

  const rows: RankedBar[] = (capped ? ranked.slice(0, 5) : ranked).map((c) => ({
    id: c.category_id,
    label: c.name,
    cents: c.total_cents,
    amount: formatCents(c.total_cents),
    color: categoryColor(c),
    saving: c.is_saving,
    detail: `${percentOfIncome(c.total_cents, net)} of income`,
    change: compare && <ChangeBadge current={c.total_cents} previous={c.previous_month_total_cents} saving={c.is_saving} suffix="" decorative />,
    changeText: compare ? changeWords(c.total_cents, c.previous_month_total_cents, c.is_saving) : undefined,
  }));

  let body;
  if (ranked.length === 0)
    body = (
      <EmptyPanel to={`/add?month=${month}`} action="Add expenses">
        No spending logged in {monthName(month)}. Log expenses as they happen, or in batches later.
      </EmptyPanel>
    );
  else if (view === "bars")
    body = (
      <>
        <RankedBars rows={rows} highlightedId={highlighted} onToggle={toggle} label="Spending by category" />
        {capped && (
          <Button variant="outline" className="mt-3 w-full" onClick={() => setAll(true)}>
            See all {ranked.length}
          </Button>
        )}
      </>
    );
  else
    body = (
      <div className="flex flex-wrap items-center gap-6">
        <Donut
          slices={donutSlices(ranked)}
          label={`Spending by category, ${formatCents(spending.total_cents)} in total`}
          centre={
            <>
              <span className="text-xs text-muted-foreground">Spent</span>
              <strong>{formatCents(spending.total_cents)}</strong>
            </>
          }
        />
        <RankedLegend rows={rows} highlightedId={highlighted} onToggle={toggle} />
      </div>
    );

  return (
    <SectionCard
      title="Spending by category"
      description={`Percent of net income${compare ? ", and change vs. last month" : ""}. Saving is counted in Spent.`}
      action={
        ranked.length > 0 && (
          <div data-shortcut="chart-type">
            <Segmented label="Chart type" value={view} options={VIEWS} onChange={setView} />
          </div>
        )
      }
    >
      {body}
    </SectionCard>
  );
}

/**
 * The donut's legend: the same rows as the bars, as buttons that only highlight.
 * @param props - The rows, the highlighted one if any, and what selecting one does.
 * @returns The list.
 */
function RankedLegend({
  rows,
  highlightedId,
  onToggle,
}: {
  rows: RankedBar[];
  highlightedId: string | null;
  onToggle: (id: string) => void;
}) {
  return (
    <ul className="m-0 min-w-0 flex-[1_1_320px] list-none p-0" aria-label="Spending by category">
      {rows.map((r) => {
        const on = highlightedId === r.id;
        return (
          <li key={r.id}>
            <button
              type="button"
              className={cn(
                rowButton,
                "grid min-h-11 grid-cols-[14px_minmax(80px,1fr)_auto_auto_auto] items-center gap-3 border border-solid border-transparent py-0.5",
                on && "border-primary bg-selected hover:bg-selected",
                highlightedId && !on && "opacity-55",
              )}
              data-highlighted={on || undefined}
              data-dimmed={(highlightedId && !on) || undefined}
              aria-pressed={on}
              aria-label={rankedBarName(r)}
              onClick={() => onToggle(r.id)}
            >
              <span className="size-3 rounded-[3px]" style={{ background: r.color }} aria-hidden="true" />
              <span className="flex items-center gap-2 font-semibold" aria-hidden="true">
                {r.label}{" "}
                {showSavingBadge(r) && <Badge variant="saving">Saving</Badge>}
              </span>{" "}
              <span className="text-[13px] font-semibold tabular-nums" aria-hidden="true">{r.amount}</span>{" "}
              <span className="text-[13px] text-muted-foreground tabular-nums" aria-hidden="true">{r.detail}</span>{" "}
              <span className="text-[13px]" aria-hidden="true">{r.change}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
