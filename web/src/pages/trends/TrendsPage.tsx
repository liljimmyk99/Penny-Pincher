import { useState } from "react";
import { formatCount } from "../../lib/format";
import { Link, useSearchParams } from "react-router";
import {
  errorMessage,
  useAllMerchants,
  useCategories,
  useCustomTrend,
  useMonthExpenses,
  useSavedTrendMutations,
  useSavedTrends,
  type Schemas,
} from "../../api";
import { PeriodBars, Sparkline } from "../../charts/PeriodBars";
import { RankedBars, type RankedBar } from "../../charts/RankedBars";
import { categoryColor } from "../summary/summary";
import { Ellipsis, Plus } from "lucide-react";
import { ChangeText } from "@/components/ChangeBadge";
import { LoadingSection } from "@/components/LoadingSection";
import { SectionCard } from "@/components/SectionCard";
import { Segmented } from "@/components/Segmented";
import { StatTile, TileRow } from "@/components/StatTile";
import { LoadError } from "@/components/LoadError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { formatMonth, formatShortDate, monthName, todayISO } from "../../lib/dates";
import { changeTone } from "../../lib/change";
import { formatCents } from "../../lib/money";
import { Page } from "../Page";
import { CategoryTrends } from "./CategoryTrends";
import { DeleteTrendDialog } from "./DeleteTrendDialog";
import { NewTrendDialog } from "./NewTrendDialog";
import { toast } from "../../lib/toast";
import {
  describeMatch,
  fetchRange,
  lastPurchase,
  needsExactFetch,
  matchesTrend,
  rangeLabel,
  toRange,
  transactionsLink,
  trendRange,
  trendStats,
  valueOf,
  type Measure,
} from "./trends";

type Trend = Schemas["SavedTrend"];

const count = { format: formatCount };
/**
 * A figure as text.
 * @param v - Integer cents, or a number of entries.
 * @param m - The measure, which says which of the two it is.
 * @returns The amount or count.
 */
const formatValue = (v: number, m: Measure) => (m === "count" ? count.format(v) : formatCents(v));
/**
 * A measure's name.
 * @param m - The measure.
 * @returns "Count" or "Amount".
 */
const measureLabel = (m: Measure) => (m === "count" ? "Count" : "Amount");
/**
 * A month's name in three letters.
 * @param month - `YYYY-MM`.
 * @returns For example "Mar".
 */
const shortMonth = (month: string) => monthName(month).slice(0, 3);
const MEASURES = [
  { value: "amount", label: "Amount" },
  { value: "count", label: "Count" },
] as const;

/**
 * Names for a trend's match, from the merchant and category lists.
 * @param t - The trend, if there is one.
 * @returns The names; null when the trend has none or they are still loading.
 */
function useMatchNames(t: Trend | undefined) {
  const merchants = useAllMerchants();
  const categories = useCategories();
  return {
    merchant: t?.merchant_id ? (merchants.data?.find((m) => m.id === t.merchant_id)?.name ?? null) : null,
    category: t?.category_id ? (categories.data?.find((c) => c.id === t.category_id)?.name ?? null) : null,
  };
}

/**
 * Trends (web/AGENTS.md "Trends").
 * @returns The page. The view is in the address (`?tab=category`).
 */
export function TrendsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "category" ? "category" : "custom";
  /**
   * Switches the view, without a new history entry.
   * @param next - The view.
   */
  const setTab = (next: "custom" | "category") =>
    setParams((p) => { p.set("tab", next); return p; }, { replace: true });

  return (
    <Page title="Trends">
      <Tabs value={tab} onValueChange={(v) => setTab(v === "category" ? "category" : "custom")} className="gap-4">
        <TabsList variant="line" aria-label="Trend views" className="w-full justify-start border-b border-solid border-x-0 border-t-0 border-border">
          <TabsTrigger value="custom" className="flex-none px-4">Custom trends</TabsTrigger>
          <TabsTrigger value="category" className="flex-none px-4">By category</TabsTrigger>
        </TabsList>
        <TabsContent value="custom">
          <CustomTrends />
        </TabsContent>
        <TabsContent value="category">
          <CategoryTrends />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

/**
 * The list of saved trends beside the selected one, with the create, edit and delete dialogs. The
 * selected trend is in the address (`?trend=`); without it the first is shown.
 * @returns The two columns.
 */
function CustomTrends() {
  const [params, setParams] = useSearchParams();
  const saved = useSavedTrends();
  const { remove } = useSavedTrendMutations();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const selectedId = params.get("trend");
  const selected = saved.data?.find((t) => t.id === selectedId) ?? saved.data?.[0];
  const names = useMatchNames(selected);
  /**
   * Shows a trend, without a new history entry.
   * @param id - The trend's id.
   */
  const select = (id: string) => setParams((p) => { p.set("trend", id); return p; }, { replace: true });

  /**
   * Deletes a trend and says so in a toast. A failure shows in the dialog.
   * @param trend - The trend.
   */
  function confirmDelete(trend: Trend) {
    setDeleteError(null);
    remove.mutate(trend.id, {
      onSuccess: () => {
        setDeleting(false);
        // The first remaining trend is shown.
        setParams((p) => { p.delete("trend"); return p; }, { replace: true });
        toast(`Deleted “${trend.name}”`);
      },
      onError: (err) => setDeleteError(errorMessage(err)),
    });
  }

  return (
    <div className="grid items-start gap-4 min-[900px]:grid-cols-[minmax(240px,320px)_minmax(0,1fr)]">
      <SectionCard
        title="Saved trends"
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            New trend
          </Button>
        }
        contentClassName="px-3"
      >
        {saved.isPending ? (
          <LoadingSection label="trends" rows={3} />
        ) : saved.isError ? (
          <LoadError message={`Couldn’t load saved trends. ${errorMessage(saved.error)}`} onRetry={() => void saved.refetch()} />
        ) : saved.data.length === 0 ? (
          <p className="m-0 px-2 text-muted-foreground">No saved trends yet. Create one to follow a merchant, category or note over time.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {saved.data.map((t) => (
              <TrendItem key={t.id} trend={t} selected={t.id === selected?.id} onSelect={() => select(t.id)} />
            ))}
          </ul>
        )}
      </SectionCard>

      {selected ? (
        <TrendDetail key={selected.id} trend={selected} onEdit={() => setEditing(true)} onDelete={() => setDeleting(true)} />
      ) : (
        <div />
      )}

      {selected && editing && (
        <NewTrendDialog
          open
          trend={selected}
          merchantName={names.merchant}
          onClose={() => setEditing(false)}
          onCreated={() => {
            setEditing(false);
            toast("Trend saved");
          }}
        />
      )}
      {selected && deleting && (
        <DeleteTrendDialog
          trend={selected}
          pending={remove.isPending}
          error={deleteError}
          onDelete={() => confirmDelete(selected)}
          onCancel={() => {
            setDeleting(false);
            setDeleteError(null);
          }}
        />
      )}

      <NewTrendDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(t) => {
          setCreating(false);
          select(t.id);
        }}
      />
    </div>
  );
}

/**
 * A trend fetched from January 1 at the latest (for Year to date), and cut back to its range.
 * Only a mid-month since date this year needs a second, exact request; otherwise both ranges are
 * the same query.
 * @param trend - The trend.
 * @param currentMonth - `YYYY-MM`.
 * @returns The trend cut back to its range (`trimmed`), the buckets for Year to date, and the two
 *   requests' joint state.
 */
function useTrendData(trend: Trend, currentMonth: string) {
  const wide = useCustomTrend(trend, fetchRange(trend, currentMonth));
  const main = useCustomTrend(trend, needsExactFetch(trend, currentMonth) ? trendRange(trend, currentMonth) : fetchRange(trend, currentMonth));
  const trimmed = main.data && { ...main.data, ...toRange(main.data, trend, currentMonth) };
  return {
    trimmed,
    ytdBuckets: wide.data?.buckets,
    isPending: main.isPending || wide.isPending,
    isError: main.isError || wide.isError,
    error: main.error ?? wide.error,
    refetch: () => Promise.all([main.refetch(), wide.refetch()]),
  };
}

/**
 * A saved trend in the list: its name, what it matches, the last purchase and a sparkline.
 * @param props - The trend, whether it is selected, and what selecting it does.
 * @returns The list item.
 */
function TrendItem({ trend, selected, onSelect }: { trend: Trend; selected: boolean; onSelect: () => void }) {
  const today = todayISO();
  const data = useTrendData(trend, today.slice(0, 7));
  const names = useMatchNames(trend);
  const match = describeMatch(trend, names.merchant, names.category);
  const values = (data.trimmed?.buckets ?? []).map((b) => valueOf(b, trend.measure));
  const last = lastPurchase(data.trimmed?.last_date ?? null, today);
  return (
    <li>
      <button
        type="button"
        className={cn(
          "flex w-full cursor-pointer items-center gap-3 rounded-md border border-solid border-transparent bg-transparent px-2 py-2.5 text-left text-foreground [font:inherit] hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:outline-none",
          selected && "border-primary bg-selected text-selected-foreground hover:bg-selected",
        )}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{trend.name}</span>
          <span className="text-[13px] text-muted-foreground">{match} · {measureLabel(trend.measure)}</span>
          {last && <span className="text-[13px] text-muted-foreground">{last}</span>}
        </span>
        {values.length > 0 && <Sparkline values={values} />}
        {values.length > 0 && (
          <span className="sr-only">
            Last {values.length} months, {measureLabel(trend.measure).toLowerCase()}:{" "}
            {values.map((v) => formatValue(v, trend.measure)).join(", ")}.
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * The menu with Edit and Delete.
 * @param props - The two actions.
 * @returns The menu and its button.
 */
function TrendActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Trend actions">
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>Edit trend</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>Delete trend</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The selected trend: its definition, totals, chart, category breakdown and, once a month is
 * picked, that month's entries. The measure can be switched here without changing the saved trend.
 * @param props - The trend and what Edit and Delete do.
 * @returns The card.
 */
function TrendDetail({ trend, onEdit, onDelete }: { trend: Trend; onEdit: () => void; onDelete: () => void }) {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const data = useTrendData(trend, currentMonth);
  const names = useMatchNames(trend);
  const [measure, setMeasure] = useState<Measure>(trend.measure);
  const [month, setMonth] = useState<string | null>(null);

  const actions = <TrendActions onEdit={onEdit} onDelete={onDelete} />;
  if (data.isPending)
    return (
      <SectionCard title={trend.name} action={actions}>
        <LoadingSection label={trend.name} rows={4} />
      </SectionCard>
    );
  if (data.isError)
    return (
      <SectionCard title={trend.name} action={actions}>
        <LoadError message={`Couldn’t load this trend. ${errorMessage(data.error)}`} onRetry={() => void data.refetch()} />
      </SectionCard>
    );

  const { buckets, series, last_date } = data.trimmed!;
  const last = lastPurchase(last_date, today);
  const span = rangeLabel(trend);
  // Year to date reads everything fetched (from January 1); the rest only the range.
  const stats = { ...trendStats(buckets, measure, currentMonth), ytd: trendStats(data.ytdBuckets!, measure, currentMonth).ytd };
  /**
   * A figure as text in the measure shown.
   * @param v - Integer cents, or a number of entries.
   * @returns The amount or count.
   */
  const fmt = (v: number) => formatValue(v, measure);
  const bars = buckets.map((b) => {
    const v = valueOf(b, measure);
    return { id: b.period, label: shortMonth(b.period), value: v, name: `${formatMonth(b.period)}: ${fmt(v)}. Show entries` };
  });
  const delta = stats.current - stats.previous;
  const tone = changeTone(delta, false);
  const mName = names.merchant;

  const deltaText = `${delta > 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(delta))}`;

  return (
    <SectionCard
      title={trend.name}
      action={
        <div className="flex items-center gap-2">
          <Segmented label="Measure" value={measure} options={MEASURES} onChange={setMeasure} />
          {actions}
        </div>
      }
      contentClassName="flex flex-col gap-4"
    >
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Definition">
        <li>
          <Badge variant="secondary">{describeMatch(trend, mName, names.category)}</Badge>
        </li>
        <li>
          <Badge variant="secondary">{span}</Badge>
        </li>
        {trend.split_by_category && (
          <li>
            <Badge variant="secondary">Split by category</Badge>
          </li>
        )}
        <li>
          <Badge variant="secondary">{stats.since ? `Tracking since ${formatMonth(stats.since)}` : "No matches yet"}</Badge>
        </li>
        {last && (
          <li>
            <Badge variant="secondary">{last}</Badge>
          </li>
        )}
      </ul>

      {/* Two or four to a row, never one alone (#320). */}
      <div className="@container">
        <TileRow label="Trend totals" className="grid grid-cols-2 @min-[880px]:grid-cols-4 [&>*]:min-w-0">
          <StatTile label="Year to date" value={fmt(stats.ytd)} sub={currentMonth.slice(0, 4)} />
          <StatTile
            label="Monthly average"
            value={fmt(stats.monthlyAverage)}
            sub={
              tone === "none" ? (
                `${monthName(currentMonth)} same as last month`
              ) : (
                <>
                  <ChangeText
                    tone={tone}
                    text={deltaText}
                    words={`${tone === "worse" ? "Worse" : "Better"}: ${delta > 0 ? "+" : "−"}${fmt(Math.abs(delta))} this month vs. last month`}
                  />{" "}
                  this month vs. last
                </>
              )
            }
          />
          <StatTile
            label="Peak month"
            value={stats.peak ? fmt(stats.peak.value) : "—"}
            sub={stats.peak ? formatMonth(stats.peak.period) : "No matches yet"}
          />
          <StatTile
            label="Average per visit"
            value={stats.perVisitCents === null ? "—" : formatCents(stats.perVisitCents)}
            sub={span}
          />
        </TileRow>
      </div>

      <div>
        <h3 className="m-0 mb-2 text-sm font-semibold">Per month · {measureLabel(measure)}</h3>
        <PeriodBars
          bars={bars}
          selectedId={month}
          onSelect={(id) => setMonth((m) => (m === id ? null : id))}
          label={`${trend.name}, ${measureLabel(measure).toLowerCase()} per month`}
          summary={`${trend.name}, ${measureLabel(measure).toLowerCase()} per month, ${span.toLowerCase()}. ${
            stats.peak ? `Peak ${formatMonth(stats.peak.period)}: ${fmt(stats.peak.value)}.` : "No matches yet."
          } Select a month to list its entries.`}
        />
      </div>
      {trend.split_by_category && series && <CategoryBreakdown trend={trend} series={series} measure={measure} span={span} />}
      {month && <MonthEntries key={month} trend={trend} month={month} merchantName={mName} />}
    </SectionCard>
  );
}

/**
 * A split trend's categories over the range: ranked bars, then a row per category with its sparkline.
 * @param props - The trend, its series per category, the measure shown and the range's name.
 * @returns The section.
 */
function CategoryBreakdown({
  trend,
  series,
  measure,
  span,
}: {
  trend: Trend;
  series: Schemas["CustomTrendSeries"][];
  measure: Measure;
  span: string;
}) {
  const categories = useCategories();
  const [highlighted, setHighlighted] = useState<string | null>(null);
  /**
   * A figure as text in the measure shown.
   * @param v - Integer cents, or a number of entries.
   * @returns The amount or count.
   */
  const fmt = (v: number) => formatValue(v, measure);
  const rows: (RankedBar & { values: number[] })[] = series
    .map((s) => {
      const c = categories.data?.find((x) => x.id === s.category_id);
      const value = measure === "count" ? s.count : s.total_cents;
      return {
        id: s.category_id,
        label: c?.name ?? "—",
        cents: value,
        amount: fmt(value),
        color: categoryColor({ category_id: s.category_id, is_saving: c?.is_saving ?? false, color: c?.color ?? null }),
        saving: c?.is_saving,
        values: s.buckets.map((b) => valueOf(b, measure)),
      };
    })
    .sort((a, b) => b.cents - a.cents);
  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 text-sm font-semibold">By category · {span}</h3>
      {rows.length === 0 ? (
        <p className="m-0 text-muted-foreground">No matches in this range.</p>
      ) : (
        <>
          <RankedBars
            rows={rows}
            highlightedId={highlighted}
            onToggle={(id) => setHighlighted((h) => (h === id ? null : id))}
            label={`${trend.name} by category, ${measureLabel(measure).toLowerCase()}`}
          />
          <ul className="m-0 flex list-none flex-col p-0" aria-label={`${trend.name} per category, per month`}>
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex items-center gap-3 border-b border-solid border-x-0 border-t-0 border-border px-2 py-2 tabular-nums"
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 font-semibold">{r.label}</span>
                <Sparkline values={r.values} />
                <span className="font-semibold">{r.amount}</span>
                <span className="sr-only">
                  Per month: {r.values.map(fmt).join(", ")}.
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * One month's entries that match the trend, with a link to them in Transactions.
 * @param props - The trend, the month (`YYYY-MM`), and the matched merchant's name once loaded.
 * @returns The section.
 */
function MonthEntries({ trend, month, merchantName }: { trend: Trend; month: string; merchantName: string | null }) {
  const expenses = useMonthExpenses(month);
  const categories = useCategories();
  const rows = (expenses.data ?? []).filter((e) => matchesTrend(e, trend));
  /**
   * A category's name by id.
   * @param id - The category's id.
   * @returns The name, or "—".
   */
  const catName = (id: string) => categories.data?.find((c) => c.id === id)?.name ?? "—";
  return (
    <div className="border-t border-solid border-x-0 border-b-0 border-border pt-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 text-base font-semibold">{formatMonth(month)} entries</h3>
        <Button asChild variant="outline">
          <Link to={transactionsLink(trend, month, merchantName)}>Open in Transactions</Link>
        </Button>
      </div>
      {expenses.isPending ? (
        <LoadingSection label="entries" rows={2} className="mt-2" />
      ) : expenses.isError ? (
        <div className="mt-2">
          <LoadError message={`Couldn’t load entries. ${errorMessage(expenses.error)}`} />
        </div>
      ) : rows.length === 0 ? (
        <p className="m-0 mt-2 text-muted-foreground">No matching entries in {monthName(month)}.</p>
      ) : (
        <ul className="m-0 mt-2 list-none p-0">
          {rows.map((e) => {
            const refund = e.amount_cents < 0;
            return (
              <li
                key={e.id}
                data-refund={refund || undefined}
                className={cn(
                  "grid grid-cols-[60px_minmax(0,1fr)_auto] gap-3 border-b border-solid border-x-0 border-t-0 border-border px-2 py-2 tabular-nums",
                  refund && "bg-refund-row text-refund-text",
                )}
              >
                <span className={refund ? undefined : "text-muted-foreground"}>{formatShortDate(e.date)}</span>
                <span className="flex flex-col font-semibold">
                  {e.merchant.name}
                  <span className={cn("text-[13px] font-normal", !refund && "text-muted-foreground")}>
                    {catName(e.category_id)}
                    {e.note ? ` · ${e.note}` : ""}
                    {refund ? " · Refund" : ""}
                  </span>
                </span>
                <span className="font-semibold">{formatCents(e.amount_cents)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
