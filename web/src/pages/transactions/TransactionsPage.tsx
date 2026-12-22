import { useEffect, useState, type ReactNode } from "react";
import { formatCount } from "../../lib/format";
import { Link, useLocation, useSearchParams } from "react-router";
import {
  errorMessage,
  useCategories,
  useEntryMutations,
  useExpensesById,
  useIncomeSources,
  useLabelMutations,
  useMonthExpenses,
  useMonthIncome,
  usePreferences,
  type Schemas,
} from "../../api";
import { CheckIcon, CopyIcon, LinkIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { DeleteDialog } from "../../components/DeleteDialog";
import { LabelBadges, LabelPicker, LabelSelect } from "../../components/LabelControls";
import { ErrorAlert, LoadError } from "../../components/LoadError";
import { MonthSwitcher } from "../../components/MonthSwitcher";
import { SectionCard } from "../../components/SectionCard";
import { Segmented } from "../../components/Segmented";
import { StatTile } from "../../components/StatTile";
import { UnconfirmedBadge } from "../../components/UnconfirmedBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Toggle } from "@/components/ui/toggle";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { toast } from "../../lib/toast";
import { formatDayHeading, formatShortDate, monthName, monthOf } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { useMonthParam } from "../../lib/useMonthParam";
import { ApplyTemplateDialog } from "../months/ApplyTemplateDialog";
import { NewMonthOffer } from "../months/NewMonthOffer";
import { SaveAsTemplateDialog } from "../months/SaveAsTemplateDialog";
import { UnconfirmedBanner } from "../months/UnconfirmedBanner";
import { Page } from "../Page";
import { EditExpenseDialog } from "./EditExpenseDialog";
import { EditIncomeDialog } from "./EditIncomeDialog";
import { LinkRefundDialog } from "./LinkRefundDialog";
import {
  describeOriginal,
  isRefund,
  matchesRefundFilter,
  originalStatus,
  refundTag,
  refundTotals,
  type RefundFilter,
} from "./refunds";

import { categoryTotals, matchesIncomeSearch, matchesSearch, sumCents } from "./totals";
import { SortableHead, SortMenu } from "../../components/SortableHead";
import { readSort, sortParams, sortRows, type SortColumn, type SortState } from "../../lib/sort";
type Target = { kind: "expense"; item: Schemas["Expense"] } | { kind: "income"; item: Schemas["IncomeEntry"] };

type Tab = "expenses" | "income";

const count = { format: formatCount };
/**
 * A count with the right noun.
 * @param n - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other number.
 * @returns For example "3 entries".
 */
const plural = (n: number, one: string, many: string) => `${count.format(n)} ${n === 1 ? one : many}`;

const REFUND_FILTERS: { value: RefundFilter | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "refunds", label: "Refunds" },
  { value: "unlinked", label: "Not linked" },
];
/**
 * Reads the refund filter from the address.
 * @param v - The `?show=` value.
 * @returns The filter, or null for all entries (also when the value is unknown).
 */
const asRefundFilter = (v: string | null): RefundFilter | null => (v === "refunds" || v === "unlinked" ? v : null);

type ExpenseKey = "date" | "merchant" | "category" | "note" | "amount";
type IncomeKey = "date" | "source" | "note" | "gross" | "net";
const EXPENSE_COLUMNS: SortColumn<ExpenseKey>[] = [
  { key: "date", label: "Date", kind: "date" },
  { key: "merchant", label: "Merchant", kind: "text" },
  { key: "category", label: "Category", kind: "text" },
  { key: "note", label: "Note", kind: "text" },
  { key: "amount", label: "Amount", kind: "amount" },
];
const INCOME_COLUMNS: SortColumn<IncomeKey>[] = [
  { key: "date", label: "Date", kind: "date" },
  { key: "source", label: "Source", kind: "text" },
  { key: "note", label: "Note", kind: "text" },
  { key: "gross", label: "Gross", kind: "amount" },
  { key: "net", label: "Net", kind: "amount" },
];
/**
 * Finds a column.
 * @param columns - The tab's columns.
 * @param key - The column's key.
 * @returns The column.
 */
const col = <K extends string>(columns: SortColumn<K>[], key: K) => columns.find((c) => c.key === key)!;

/**
 * A tab's sort from the address; `?sort=oldest|amount` are links from before column sorting.
 * @param columns - The tab's columns.
 * @param filters - The filters, with the raw sort from the address.
 * @returns The column and direction.
 */
function tabSort<K extends string>(columns: SortColumn<K>[], filters: Filters): SortState<K> {
  if (filters.sort === "oldest") return { key: columns[0].key, order: "asc" };
  // Old `?sort=amount` (no order) was largest first on the last column: Amount, or Net on income.
  if (filters.sort === "amount" && !filters.order) return { key: columns[columns.length - 1].key, order: "desc" };
  return readSort(columns, filters.sort, filters.order);
}

type OnSort = <K extends string>(columns: SortColumn<K>[], next: SortState<K>) => void;

/** Each refund tag's badge (web/AGENTS.md "Refunds"). */
const TAG_VARIANT = {
  full: "refund",
  partial: "refund",
  earlier: "selected",
  unlinked: "secondary",
} as const satisfies Record<NonNullable<ReturnType<typeof refundTag>>["kind"], string>;

/**
 * Where a refund's "Refund for" link points: the original's row in its own month.
 * @param id - The expense's id.
 * @returns The row's element id, without "#".
 */
const expenseAnchor = (id: string) => `expense-${id}`;

/** Filters shared by both tabs and the list under them. */
interface Filters {
  search: string;
  /** Raw `?sort=` and `?order=`; each tab reads them against its own columns (`tabSort`). */
  sort: string | null;
  order: string | null;
  categoryFilter: string | null;
  refundFilter: RefundFilter | null;
  labelFilter: string | null;
}

/**
 * Every income entry and expense in a month (web/AGENTS.md "Transactions").
 * The address holds the month (`?month=`, shared with Summary and Add
 * entries), the tab (`?tab=income`), the category filter (`?category=`), the
 * refund filter (`?show=refunds|unlinked`), the search (`?q=`) and the sort
 * (`?sort=merchant&order=desc`, any column). Totals are summed here from the month's entries,
 * so an edit or delete refreshes them with the lists.
 * @returns The page with its dialogs.
 */
export function TransactionsPage() {
  const [month, setMonth] = useMonthParam();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "income" ? "income" : "expenses";
  const filters: Filters = {
    search: params.get("q") ?? "",
    sort: params.get("sort"),
    order: params.get("order"),
    categoryFilter: params.get("category"),
    refundFilter: asRefundFilter(params.get("show")),
    labelFilter: params.get("label"),
  };
  const [editing, setEditing] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState<Target | null>(null);
  const [linking, setLinking] = useState<Schemas["Expense"] | null>(null);
  const [monthDialog, setMonthDialog] = useState<"apply" | "save" | null>(null);
  // "a t" and "a s" arrive as router state; each navigation is taken once.
  const location = useLocation();
  const [seenKey, setSeenKey] = useState("");
  const asked = (location.state as { monthDialog?: "apply" | "save" } | null)?.monthDialog;
  if (asked && seenKey !== location.key) {
    setSeenKey(location.key);
    setMonthDialog(asked);
  }
  // Months the user chose to start blank (this visit only; it's not data).
  const [blank, setBlank] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const categories = useCategories();
  /**
   * A category's name by id.
   * @param id - The category's id.
   * @returns The name, or "—".
   */
  const categoryName = (id: string) => categories.data?.find((c) => c.id === id)?.name ?? "—";
  const expenses = useMonthExpenses(month);
  const income = useMonthIncome(month);
  const loaded = expenses.isSuccess && income.isSuccess;
  const isEmpty = loaded && expenses.data.length === 0 && income.data.length === 0;
  const { updateExpense, updateIncome } = useEntryMutations();


  /**
   * Per-row Confirm: marks one template copy as checked, as-is.
   * @param target - The entry. A failure shows above the list.
   */
  async function confirmOne(target: Target) {
    setConfirmError(null);
    try {
      if (target.kind === "expense") await updateExpense.mutateAsync({ id: target.item.id, body: { confirmed: true } });
      else await updateIncome.mutateAsync({ id: target.item.id, body: { confirmed: true } });
    } catch (err) {
      setConfirmError(`Couldn’t confirm that entry. ${errorMessage(err)}`);
    }
  }

  /**
   * Changes one filter in the address, without a new history entry.
   * @param key - The query parameter.
   * @param value - Its value; null or "" removes it.
   */
  function setParam(key: string, value: string | null) {
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  }

  /**
   * Puts the sort order in the address. The default order is left out.
   * @param columns - The tab's columns.
   * @param next - The column and direction.
   */
  const setSort: OnSort = (columns, next) => {
    const { sort, order } = sortParams(columns, next);
    setParams(
      (p) => {
        for (const [key, value] of [["sort", sort], ["order", order]] as const) {
          if (value) p.set(key, value);
          else p.delete(key);
        }
        return p;
      },
      { replace: true },
    );
  };

  return (
    <Page
      title="Transactions"
      actions={
        <>
          <MonthSwitcher month={month} onChange={setMonth} />
          <Button variant="ghost" onClick={() => setMonthDialog("apply")}>
            <CopyIcon aria-hidden="true" />
            Apply template…
          </Button>
          <Button variant="ghost" disabled={!loaded || isEmpty} onClick={() => setMonthDialog("save")}>
            Save as template…
          </Button>
          <Button variant="ghost" asChild>
            <Link to={`/add?month=${month}`}>
              <PlusIcon aria-hidden="true" />
              Add entries
            </Link>
          </Button>
        </>
      }
    >
      <UnconfirmedBanner month={month} />
      {confirmError && <ErrorAlert>{confirmError}</ErrorAlert>}
      {isEmpty && !blank.has(month) && (
        <NewMonthOffer
          key={month}
          month={month}
          onStartBlank={() => setBlank((b) => new Set(b).add(month))}
        />
      )}
      <Controls month={month} tab={tab} filters={filters} onParam={setParam} onSort={setSort} />
      {tab === "income" ? (
        <IncomeSection
          month={month}
          filters={filters}
          onSort={setSort}
          onConfirm={(item) => void confirmOne({ kind: "income", item })}
          onEdit={(item) => setEditing({ kind: "income", item })}
          onDelete={(item) => setDeleting({ kind: "income", item })}
        />
      ) : (
        <SpendingSections
          month={month}
          filters={filters}
          onSort={setSort}
          onEdit={(item) => setEditing({ kind: "expense", item })}
          onDelete={(item) => setDeleting({ kind: "expense", item })}
          onLink={setLinking}
          onConfirm={(item) => void confirmOne({ kind: "expense", item })}
        />
      )}
      {editing?.kind === "expense" && (
        <EditExpenseDialog key={editing.item.id} expense={editing.item} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === "income" && (
        <EditIncomeDialog key={editing.item.id} entry={editing.item} onClose={() => setEditing(null)} />
      )}
      {linking && (
        <LinkRefundDialog
          key={linking.id}
          refund={linking}
          categoryName={categoryName}
          onClose={() => setLinking(null)}
          onLinked={(original) => {
            setLinking(null);
            toast(`Refund linked to ${original.merchant.name} · ${formatShortDate(original.date)}`);
          }}
        />
      )}
      <ConfirmDelete target={deleting} onDone={() => setDeleting(null)} />
      <ApplyTemplateDialog
        key={`apply-${month}`}
        month={month}
        open={monthDialog === "apply"}
        onClose={() => setMonthDialog(null)}
        onApplied={() => setMonthDialog(null)}
      />
      {monthDialog === "save" && loaded && !isEmpty && (
        <SaveAsTemplateDialog
          month={month}
          open
          onClose={() => setMonthDialog(null)}
          onSaved={(t) => {
            setMonthDialog(null);
            toast(`Saved ${monthName(month)} as the template “${t.name}”`);
          }}
        />
      )}
    </Page>
  );
}

/** Muted text for an empty cell or a status line. */
const muted = "text-muted-foreground";
const statusLine = "m-0 px-5 pb-1 text-muted-foreground";

/**
 * The category with entries this month that `id` names, or null (a stale `?category=`).
 * @param totals - The month's categories with entries.
 * @param id - The category from the address.
 * @returns The id, or null.
 */
const activeCategory = (totals: ReturnType<typeof categoryTotals>, id: string | null) =>
  id && totals.some((t) => t.category.id === id) ? id : null;

/* ---- Controls ----------------------------------------------------------- */

/**
 * Expenses | Income, the filter field, the category select (expenses only) and the sort.
 * @param props - The month (`YYYY-MM`), the tab, the filters and what to do with new ones.
 * @returns The toolbar row.
 */
function Controls({
  month,
  tab,
  filters,
  onParam,
  onSort,
}: {
  month: string;
  tab: Tab;
  filters: Filters;
  onParam: (key: string, value: string | null) => void;
  onSort: OnSort;
}) {
  const isMobile = useIsMobile();
  const expenses = useMonthExpenses(month);
  const categories = useCategories();
  const totals = categoryTotals(expenses.data ?? [], categories.data ?? []);
  const selected = activeCategory(totals, filters.categoryFilter);
  const all = expenses.data ?? [];
  const refunds = all.filter((e) => matchesRefundFilter(e, "refunds")).length;
  /**
   * How many of the month's expenses a refund filter would show, ignoring the other filters.
   * @param v - The filter, or null for all.
   * @returns The number of entries.
   */
  const refundCount = (v: RefundFilter | null) => (v === null ? all.length : all.filter((e) => matchesRefundFilter(e, v)).length);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented
        label="Entry type"
        value={tab}
        options={[
          { value: "expenses", label: "Expenses" },
          { value: "income", label: "Income" },
        ]}
        onChange={(t) => onParam("tab", t === "income" ? "income" : null)}
      />
      <label className="relative block w-full min-w-[200px] flex-1 md:max-w-[320px]">
        <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <span className="sr-only">Filter by merchant or note</span>
        <Input type="search" className="pl-9" placeholder="Filter by merchant or note" value={filters.search} onChange={(e) => onParam("q", e.target.value)} />
      </label>
      {tab === "expenses" && (
        <Select value={selected ?? "all"} onValueChange={(v) => onParam("category", v === "all" ? null : v)}>
          <SelectTrigger aria-label="Category" className="w-full md:w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {totals.map((t) => (
              <SelectItem key={t.category.id} value={t.category.id}>
                {t.category.name} · {count.format(t.count)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {tab === "expenses" && (
        <LabelSelect value={filters.labelFilter ?? undefined} onChange={(id) => onParam("label", id ?? null)} className="w-full md:w-[180px]" />
      )}
      {/* The refund filter sits with the other filters, and only in months that have refunds. */}
      {tab === "expenses" && refunds > 0 && (
        <div role="group" aria-label="Filter by refund" className="flex flex-wrap gap-2">
          {REFUND_FILTERS.map(({ value, label }) => (
            <Toggle
              key={label}
              variant="outline"
              className="rounded-full px-3.5"
              pressed={value === filters.refundFilter}
              onPressedChange={() => onParam("show", value)}
            >
              {label} <span className="font-medium opacity-80 tabular-nums">{count.format(refundCount(value))}</span>
            </Toggle>
          ))}
        </div>
      )}
      {/* Desktop sorts from the table headings; phones have none. */}
      {isMobile &&
        (tab === "income" ? (
          <SortMenu columns={INCOME_COLUMNS} sort={tabSort(INCOME_COLUMNS, filters)} onSort={(n) => onSort(INCOME_COLUMNS, n)} className="w-full" />
        ) : (
          <SortMenu columns={EXPENSE_COLUMNS} sort={tabSort(EXPENSE_COLUMNS, filters)} onSort={(n) => onSort(EXPENSE_COLUMNS, n)} className="w-full" />
        ))}
    </div>
  );
}

/* ---- Shared row pieces -------------------------------------------------- */

/**
 * Nothing in this month matches; a text filter can carry on in Search across every month.
 * @param props - What the list holds, the filter text, and the type to search for.
 * @returns The line.
 */
function NoMatch({ noun, search, type }: { noun: string; search: string; type: "expense" | "income" }) {
  const q = search.trim();
  return (
    <p className={statusLine}>
      No {noun} {noun === "income" ? "matches" : "match"} this month.{" "}
      {q ? (
        <Link to={`/search?${new URLSearchParams({ q, type })}`}>Search all months for “{q}”</Link>
      ) : (
        "Try another filter."
      )}
    </p>
  );
}

/**
 * Confirm, Link… and Delete; they sit beside the row, so a click on them never opens the editor.
 * @param props - The entry's name for the buttons' labels, and the actions. Link… and Confirm show
 *   only when given.
 * @returns The buttons.
 */
function RowActions({
  name,
  labelFor,
  onDelete,
  onLink,
  onConfirm,
}: {
  name: string;
  onDelete: () => void;
  onLink?: () => void;
  /** Only for unconfirmed template copies. */
  onConfirm?: () => void;
  /** Offers the label picker; not on refunds, which take their expense's labels. */
  labelFor?: Schemas["Expense"];
}) {
  return (
    <div className="inline-flex items-center justify-end gap-1 max-md:flex-wrap" onClick={(e) => e.stopPropagation()}>
      {onConfirm && (
        <Button variant="outline" size="sm" className="border-brand text-unconfirmed-text hover:text-unconfirmed-text" data-row-action="confirm" aria-label={`Confirm ${name}`} onClick={onConfirm}>
          <CheckIcon aria-hidden="true" />
          Confirm
        </Button>
      )}
      {labelFor && !isRefund(labelFor) && <ExpenseLabels expense={labelFor} name={name} />}
      {onLink && (
        <Button variant="ghost" size="sm" aria-label={`Link ${name}`} onClick={onLink}>
          <LinkIcon aria-hidden="true" />
          Link…
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        className="hover:bg-danger-alert hover:text-danger-alert-foreground"
        data-row-action="delete"
        aria-label={`Delete ${name}`}
        onClick={onDelete}
      >
        <Trash2Icon aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * The row's label picker; each tick saves at once.
 * @param props - The expense and its name for assistive tech.
 * @returns The picker, and an error when saving fails.
 */
function ExpenseLabels({ expense, name }: { expense: Schemas["Expense"]; name: string }) {
  const { set } = useLabelMutations();
  return (
    <LabelPicker
      name={`Labels for ${name}`}
      value={expense.label_ids}
      onChange={(label_ids) =>
        set.mutate(
          { id: expense.id, label_ids },
          { onError: (err) => toast.error(`Couldn’t save the label. ${errorMessage(err)}`) },
        )
      }
    />
  );
}

/** The text-only button that opens a row's editor for keyboard users; a click anywhere on the row does the same. */
// min-h-6: a dense table control is at least 24px (web/AGENTS.md "Touch targets"); the whole row is the large target.
const openButton = "min-h-6 cursor-pointer bg-transparent p-0 text-left font-inherit text-inherit focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * Phone lists: rows under a heading for each day ("Sat, Dec 12"). Consecutive entries of one date share a heading.
 * @param props - The list's name, the entries already in order, `flat`, and how to draw one.
 * @returns The list.
 */
function DayGroups<T extends { id: string; date: string }>({
  label,
  items,
  flat = false,
  children,
}: {
  label: string;
  items: T[];
  /** One list with no day headings: for any sort but date. */
  flat?: boolean;
  children: (item: T) => ReactNode;
}) {
  const groups: { date: string; items: T[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, items: [item] });
  }
  if (flat)
    return (
      <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li key={item.id} className="[border-top:1px_solid_var(--border)] first:border-t-0">
            {children(item)}
          </li>
        ))}
      </ul>
    );
  return (
    <div aria-label={label} role="group" className="flex flex-col">
      {groups.map((g) => (
        <section key={g.date} aria-label={formatDayHeading(g.date)}>
          <h3 className="m-0 px-5 pt-3 pb-1 text-[13px] font-medium text-muted-foreground">{formatDayHeading(g.date)}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {g.items.map((item) => (
              <li key={item.id} className="[border-top:1px_solid_var(--border)] first:border-t-0">
                {children(item)}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * The "38 entries · $4,812" line under the controls.
 * @param props - How many entries are shown and in the month, the shown ones' total in integer
 *   cents, and a word after it.
 * @returns The line, which is announced when it changes.
 */
function CountLine({ shown, total, cents, noun }: { shown: number; total: number; cents: number; noun?: string }) {
  const entries = shown === total ? plural(total, "entry", "entries") : `Showing ${count.format(shown)} of ${plural(total, "entry", "entries")}`;
  return (
    <p role="status" className="m-0 px-5 text-[13px] text-muted-foreground tabular-nums">
      {entries} · {formatCents(cents)}
      {noun ? ` ${noun}` : ""}
    </p>
  );
}

/* ---- Income ------------------------------------------------------------- */

/**
 * The Income tab's list: a table on desktop, day groups on a phone.
 * @param props - The month (`YYYY-MM`), the filters and the actions on an entry.
 * @returns The card.
 */
function IncomeSection({
  month,
  filters,
  onSort,
  onConfirm,
  onEdit,
  onDelete,
}: {
  month: string;
  filters: Filters;
  onSort: OnSort;
  onConfirm: (entry: Schemas["IncomeEntry"]) => void;
  onEdit: (entry: Schemas["IncomeEntry"]) => void;
  onDelete: (entry: Schemas["IncomeEntry"]) => void;
}) {
  const income = useMonthIncome(month);
  const sources = useIncomeSources();
  const isMobile = useIsMobile();
  const flag = useUnconfirmedFlag();
  /**
   * An income source's name by id.
   * @param id - The source's id.
   * @returns The name, or "—".
   */
  const sourceName = (id: string) => sources.data?.find((s) => s.id === id)?.name ?? "—";
  const all = income.data ?? [];
  const sort = tabSort(INCOME_COLUMNS, filters);
  const incomeValue = {
    date: (e: Schemas["IncomeEntry"]) => e.date,
    source: (e: Schemas["IncomeEntry"]) => sourceName(e.income_source_id),
    note: (e: Schemas["IncomeEntry"]) => e.note,
    gross: (e: Schemas["IncomeEntry"]) => e.gross_cents,
    net: (e: Schemas["IncomeEntry"]) => e.net_cents,
  }[sort.key];
  const shown = sortRows(
    all.filter((e) => matchesIncomeSearch(e, sourceName(e.income_source_id), filters.search)),
    sort,
    incomeValue,
  );
  /**
   * A sortable column heading.
   * @param key - The column.
   * @param props - Its alignment and classes.
   * @returns The heading cell.
   */
  const head = (key: IncomeKey, props?: { numeric?: boolean; className?: string }) => (
    <SortableHead column={col(INCOME_COLUMNS, key)} sort={sort} onSort={(n) => onSort(INCOME_COLUMNS, n)} {...props} />
  );
  /**
   * What an entry is called to assistive tech.
   * @param e - The entry.
   * @returns For example "income Employer Paycheck, Mar 15".
   */
  const nameOf = (e: Schemas["IncomeEntry"]) => `income ${sourceName(e.income_source_id)}${e.note ? ` ${e.note}` : ""}, ${formatShortDate(e.date)}`;

  let body;
  if (income.isPending) body = <p className={statusLine}>Loading income…</p>;
  else if (income.isError)
    body = <LoadError className="mx-5 w-auto" message={`Couldn’t load this month’s income. ${errorMessage(income.error)}`} onRetry={() => void income.refetch()} />;
  else if (all.length === 0)
    body = (
      <p className={statusLine}>
        No income logged in {monthName(month)}. <Link to={`/add?month=${month}`}>Add income</Link>
      </p>
    );
  else if (shown.length === 0) body = <NoMatch noun="income" search={filters.search} type="income" />;
  else if (isMobile)
    body = (
      <DayGroups label="Income entries" items={shown} flat={sort.key !== "date"}>
        {(e) => (
          <div data-row tabIndex={-1} data-variant={flag(e) ? "unconfirmed" : "default"} className={cn("px-5 py-2", flag(e) && "bg-unconfirmed-tint")}>
            <button type="button" className={cn(openButton, "flex w-full items-start justify-between gap-3 min-h-11")} data-row-action="edit" aria-label={`Edit ${nameOf(e)}`} onClick={() => onEdit(e)}>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant="income">{sourceName(e.income_source_id)}</Badge>
                  {flag(e) && <UnconfirmedBadge />}
                </span>
                {e.note && <span className={cn("text-[13px]", muted)}>{e.note}</span>}
              </span>
              <span className="font-semibold text-income tabular-nums">{formatCents(e.net_cents)}</span>
            </button>
            {!e.confirmed && (
              <RowActions name={nameOf(e)} onDelete={() => onDelete(e)} onConfirm={() => onConfirm(e)} />
            )}
            {e.confirmed && <RowActions name={nameOf(e)} onDelete={() => onDelete(e)} />}
          </div>
        )}
      </DayGroups>
    );
  else
    body = (
      <Table aria-label="Income entries" className="min-w-[640px]">
        <TableHeader>
          <TableRow>
            {head("date", { className: "pl-6" })}
            {head("source")}
            {head("note")}
            {head("gross", { numeric: true })}
            {head("net", { numeric: true })}
            <TableHead scope="col" className="w-[104px] pr-6">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((e) => (
            <TableRow key={e.id} data-row data-row-action="edit" tabIndex={-1} variant={flag(e) ? "unconfirmed" : "default"} className="cursor-pointer" onClick={() => onEdit(e)}>
              <TableCell className={cn("pl-6", muted)}>{formatShortDate(e.date)}</TableCell>
              <TableCell>
                <button type="button" className={openButton} aria-label={`Edit ${nameOf(e)}`} onClick={(ev) => { ev.stopPropagation(); onEdit(e); }}>
                  <Badge variant="income">{sourceName(e.income_source_id)}</Badge>
                </button>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{e.note ?? <span className={muted}>—</span>}</span>
                  {flag(e) && <UnconfirmedBadge />}
                </div>
              </TableCell>
              <TableCell numeric>{formatCents(e.gross_cents)}</TableCell>
              <TableCell numeric className="font-semibold text-income">{formatCents(e.net_cents)}</TableCell>
              <TableCell className="pr-6 text-right">
                <RowActions name={nameOf(e)} onDelete={() => onDelete(e)} onConfirm={e.confirmed ? undefined : () => onConfirm(e)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <SectionCard flush id="tx-income-h" title="Income" className={HEADER_FOR_READERS}>
      {income.isSuccess && all.length > 0 && (
        <CountLine shown={shown.length} total={all.length} cents={sumCents(shown.map((e) => e.net_cents))} noun="net" />
      )}
      {body}
    </SectionCard>
  );
}

/** The Expenses | Income tab already says which list this is, so the card's title is for screen readers. */
const HEADER_FOR_READERS = "[&>[data-slot=card-header]]:sr-only";

/**
 * Whether an entry is marked as unconfirmed (never, if Preferences turns the flags off).
 * @returns A function that says whether to mark an entry.
 */
function useUnconfirmedFlag() {
  const show = usePreferences().data?.show_unconfirmed !== false;
  return (e: { confirmed: boolean }) => show && !e.confirmed;
}

/* ---- The expense list --------------------------------------------------- */

interface SpendingProps {
  month: string;
  filters: Filters;
  onSort: OnSort;
  onEdit: (expense: Schemas["Expense"]) => void;
  onDelete: (expense: Schemas["Expense"]) => void;
  onLink: (refund: Schemas["Expense"]) => void;
  onConfirm: (expense: Schemas["Expense"]) => void;
}

/**
 * The Expenses tab: the refund figures and the list, once the month's expenses and the categories
 * have loaded.
 * @param props - The month (`YYYY-MM`), the filters and the actions on an entry.
 * @returns The sections, or a loading or error state.
 */
function SpendingSections({ month, filters, ...rest }: SpendingProps) {
  const expenses = useMonthExpenses(month);
  const categories = useCategories();

  if (expenses.isPending || categories.isPending)
    return (
      <SectionCard flush id="tx-exp-h" title="Expenses" className={HEADER_FOR_READERS}>
        <p className={statusLine}>Loading expenses…</p>
      </SectionCard>
    );
  if (expenses.isError || categories.isError)
    return (
      <SectionCard flush id="tx-exp-h" title="Expenses" className={HEADER_FOR_READERS}>
        <LoadError className="mx-5 w-auto" message={`Couldn’t load this month’s expenses. ${errorMessage(expenses.error ?? categories.error)}`} onRetry={() => {
            if (expenses.isError) void expenses.refetch();
            if (categories.isError) void categories.refetch();
          }} />
      </SectionCard>
    );

  const all = expenses.data;
  const byId = new Map(categories.data.map((c) => [c.id, c]));
  const selected = activeCategory(categoryTotals(all, categories.data), filters.categoryFilter);

  return (
    <>
      <RefundTiles month={month} expenses={all} />
      <ExpenseSection month={month} expenses={all} categories={byId} selected={selected} filters={filters} {...rest} />
    </>
  );
}

/**
 * Refunds this month, and spending before and after them; only in a month with refunds (web/AGENTS.md "Refunds").
 * @param props - The month (`YYYY-MM`) and all its expenses; the filters don't change these
 *   figures.
 * @returns The tiles, or null.
 */
function RefundTiles({ month, expenses }: { month: string; expenses: Schemas["Expense"][] }) {
  const t = refundTotals(expenses);
  if (t.refundCount === 0) return null;
  return (
    <section className="flex flex-wrap gap-4" aria-label="Refunds this month">
      <StatTile
        label="Refunds this month"
        value={formatCents(t.refundCents)}
        tone="refund"
        sub={`${plural(t.refundCount, "refund", "refunds")} · ${count.format(t.linkedCount)} linked to an expense`}
      />
      <StatTile label="Spent before refunds" value={formatCents(t.beforeCents)} sub={`Every expense logged in ${monthName(month)}`} />
      <StatTile label="Spent after refunds" value={formatCents(t.afterCents)} sub="What Summary and Trends show" />
    </section>
  );
}

/**
 * The expenses and refunds that pass the filters: a table on desktop, day groups on a phone. When
 * the address points at an entry (`#expense-<id>`), its row is scrolled to and focused.
 * @param props - The month (`YYYY-MM`), all its expenses, the categories by id, the category to
 *   show (null for all), the filters and the actions.
 * @returns The card.
 */
function ExpenseSection({
  month,
  expenses,
  categories,
  selected,
  filters,
  onSort,
  onEdit,
  onDelete,
  onLink,
  onConfirm,
}: {
  month: string;
  expenses: Schemas["Expense"][];
  categories: Map<string, Schemas["Category"]>;
  selected: string | null;
} & Omit<SpendingProps, "month">) {
  const { hash } = useLocation();
  const isMobile = useIsMobile();
  const flag = useUnconfirmedFlag();
  const { refundFilter, search } = filters;
  const sort = tabSort(EXPENSE_COLUMNS, filters);
  const expenseValue = {
    date: (e: Schemas["Expense"]) => e.date,
    merchant: (e: Schemas["Expense"]) => e.merchant.name,
    category: (e: Schemas["Expense"]) => categories.get(e.category_id)?.name,
    note: (e: Schemas["Expense"]) => e.note,
    amount: (e: Schemas["Expense"]) => e.amount_cents,
  }[sort.key];
  const shown = sortRows(
    expenses.filter(
      (e) =>
        (!selected || e.category_id === selected) &&
        (!filters.labelFilter || e.label_ids.includes(filters.labelFilter)) &&
        matchesRefundFilter(e, refundFilter) &&
        matchesSearch(e, search),
    ),
    sort,
    expenseValue,
  );
  /**
   * A sortable column heading.
   * @param key - The column.
   * @param props - Its alignment and classes.
   * @returns The heading cell.
   */
  const head = (key: ExpenseKey, props?: { numeric?: boolean; className?: string }) => (
    <SortableHead column={col(EXPENSE_COLUMNS, key)} sort={sort} onSort={(n) => onSort(EXPENSE_COLUMNS, n)} {...props} />
  );

  // Originals in this month are in the list; earlier ones are looked up by id.
  const inMonth = new Map(expenses.map((e) => [e.id, e]));
  const elsewhere = [
    ...new Set(
      expenses.flatMap((e) => (e.refunded_expense_id && !inMonth.has(e.refunded_expense_id) ? [e.refunded_expense_id] : [])),
    ),
  ];
  const fetched = useExpensesById(elsewhere);
  /**
   * The expense a refund is linked to, from this month or fetched.
   * @param refund - The refund.
   * @returns The expense, or undefined when it isn't linked or hasn't loaded.
   */
  const originalOf = (refund: Schemas["Expense"]) =>
    refund.refunded_expense_id ? (inMonth.get(refund.refunded_expense_id) ?? fetched.get(refund.refunded_expense_id)) : undefined;

  // "Refund for …" links land on the original's row: bring it into view and focus it.
  const target = hash.startsWith("#expense-") ? hash.slice(1) : null;
  const targetShown = target !== null && shown.some((e) => expenseAnchor(e.id) === target);
  useEffect(() => {
    if (!target || !targetShown) return;
    const row = document.getElementById(target);
    row?.scrollIntoView?.({ block: "center" });
    row?.focus({ preventScroll: true });
  }, [target, targetShown]);

  const refundCounts = {
    refunds: expenses.filter((e) => matchesRefundFilter(e, "refunds")).length,
    unlinked: expenses.filter((e) => matchesRefundFilter(e, "unlinked")).length,
  };

  /**
   * What an entry is called to assistive tech.
   * @param e - The entry.
   * @returns For example "refund Corner Store, Mar 14".
   */
  const nameOf = (e: Schemas["Expense"]) => `${isRefund(e) ? "refund" : "expense"} ${e.merchant.name}, ${formatShortDate(e.date)}`;

  /**
   * The merchant, its badges and the refund lines: the same on the table and the phone row.
   * @param e - The entry.
   * @param open - Whether the merchant is a button that opens the editor.
   * @returns The cell's content.
   */
  const merchantCell = (e: Schemas["Expense"], open: boolean) => {
    const refund = isRefund(e);
    const original = refund ? originalOf(e) : undefined;
    const tag = refund ? refundTag(e, original) : null;
    const status = originalStatus(e);
    return (
      <>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {open ? (
            <button type="button" className={cn(openButton, "font-medium")} aria-label={`Edit ${nameOf(e)}`} onClick={(ev) => { ev.stopPropagation(); onEdit(e); }}>
              {e.merchant.name}
            </button>
          ) : (
            <span className="font-medium">{e.merchant.name}</span>
          )}
          {refund && (
            <Badge variant={tag ? TAG_VARIANT[tag.kind] : "refund"} data-tag={tag?.kind ?? "refund"}>
              {tag?.label ?? "Refund"}
            </Badge>
          )}
          {flag(e) && <UnconfirmedBadge />}
          <LabelBadges ids={e.label_ids} />
        </div>
        {original && (
          <p data-slot="refund-for" className="mt-1 mb-0 flex items-center gap-1.5 text-xs font-semibold text-refund-text" onClick={(ev) => ev.stopPropagation()}>
            <LinkIcon aria-hidden="true" className="size-3.5 flex-none" />
            <span>
              Refund for{" "}
              <Link
                // data-slot: skips the old global link colour (controls.css) so it stays refund green.
                data-slot="refund-link"
                className="text-inherit underline"
                to={{ pathname: "/transactions", search: `?month=${monthOf(original.date)}`, hash: expenseAnchor(original.id) }}
              >
                {describeOriginal(original)}
              </Link>
            </span>
          </p>
        )}
        {status && <p data-slot="refund-status" className="mt-1 mb-0 text-xs font-semibold text-muted-foreground">{status.text}</p>}
      </>
    );
  };

  /**
   * An entry's amount, struck through when it was refunded in full.
   * @param e - The entry.
   * @returns The cell's content.
   */
  const amountCell = (e: Schemas["Expense"]) => {
    const status = originalStatus(e);
    return status?.full ? (
      <>
        <s>{formatCents(e.amount_cents)}</s>
        <span className="sr-only"> (refunded in full)</span>
      </>
    ) : (
      formatCents(e.amount_cents)
    );
  };

  /**
   * An entry's buttons. Link… is only for unlinked refunds, Confirm only for unconfirmed entries.
   * @param e - The entry.
   * @returns The buttons.
   */
  const actions = (e: Schemas["Expense"]) => (
    <RowActions
      name={nameOf(e)}
      labelFor={e}
      onDelete={() => onDelete(e)}
      onLink={isRefund(e) && !e.refunded_expense_id ? () => onLink(e) : undefined}
      onConfirm={e.confirmed ? undefined : () => onConfirm(e)}
    />
  );

  /**
   * Which tint a row gets.
   * @param e - The entry.
   * @returns The table row variant.
   */
  const rowVariant = (e: Schemas["Expense"]) =>
    // Unconfirmed wins the tint: it is the state that needs action. A refund keeps its badge and green amount.
    flag(e) ? "unconfirmed" : isRefund(e) ? "refund" : "default";

  let body;
  if (expenses.length === 0)
    body = (
      <p className={statusLine}>
        No expenses logged in {monthName(month)}. <Link to={`/add?month=${month}`}>Add expenses</Link>
      </p>
    );
  else if (shown.length === 0) body = <NoMatch noun="expenses" search={filters.search} type="expense" />;
  else if (isMobile)
    body = (
      <DayGroups label="Expenses" items={shown} flat={sort.key !== "date"}>
        {(e) => {
          const refund = isRefund(e);
          const status = originalStatus(e);
          const category = categories.get(e.category_id);
          const anchor = expenseAnchor(e.id);
          const variant = rowVariant(e);
          return (
            <div
              id={anchor}
              data-row
              tabIndex={-1}
              data-variant={variant}
              data-refund={refund || undefined}
              data-target={anchor === target || undefined}
              className={cn(
                "px-5 py-2 outline-none data-[target]:shadow-[inset_0_2px_0_var(--ring),inset_0_-2px_0_var(--ring)]",
                variant === "unconfirmed" && "bg-unconfirmed-tint",
                variant === "refund" && "bg-refund-row",
              )}
            >
              <div data-row-action="edit" className="flex items-start justify-between gap-3 min-h-11" onClick={() => onEdit(e)}>
                <div className="min-w-0">
                  {merchantCell(e, true)}
                  <p className={cn("m-0 mt-1 text-[13px]", muted)}>
                    {category?.name ?? "—"}
                    {e.note ? ` · ${e.note}` : ""}
                  </p>
                </div>
                <strong className={cn("font-semibold tabular-nums", refund && "text-refund-text", status?.full && "text-muted-foreground")}>
                  {amountCell(e)}
                </strong>
              </div>
              {actions(e)}
            </div>
          );
        }}
      </DayGroups>
    );
  else
    body = (
      <Table aria-label="Expenses" className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            {head("date", { className: "pl-6" })}
            {head("merchant")}
            {head("category")}
            {head("note")}
            {head("amount", { numeric: true })}
            <TableHead scope="col" className="w-[104px] pr-6">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((e) => {
            const refund = isRefund(e);
            const category = categories.get(e.category_id);
            const status = originalStatus(e);
            const anchor = expenseAnchor(e.id);
            const isTarget = anchor === target;
            return (
              <TableRow
                key={e.id}
                id={anchor}
                data-row
                data-row-action="edit"
                tabIndex={-1}
                variant={rowVariant(e)}
                data-refund={refund || undefined}
                data-target={isTarget || undefined}
                className="cursor-pointer outline-none data-[target]:shadow-[inset_0_2px_0_var(--ring),inset_0_-2px_0_var(--ring)]"
                onClick={() => onEdit(e)}
              >
                <TableCell data-col="date" className={cn("pl-6", muted)}>{formatShortDate(e.date)}</TableCell>
                <TableCell className="whitespace-normal">{merchantCell(e, true)}</TableCell>
                <TableCell>
                  <Badge variant={category?.is_saving ? "saving" : "secondary"}>{category?.name ?? "—"}</Badge>
                </TableCell>
                <TableCell className={muted}>{e.note ?? "—"}</TableCell>
                <TableCell
                  numeric
                  data-col="amount"
                  className={cn("font-medium", refund && "text-refund-text", status?.full && "text-muted-foreground")}
                >
                  {amountCell(e)}
                </TableCell>
                <TableCell className="pr-6 text-right">{actions(e)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );

  return (
    <SectionCard flush
      id="tx-exp-h"
      title={<span className="sr-only">Expenses</span>}
      className={cn(refundCounts.refunds === 0 && HEADER_FOR_READERS)}
      description={
        refundCounts.refunds > 0
          ? "Refunds lower spending in their own category, in the month they’re logged."
          : undefined
      }
    >
      {expenses.length > 0 && (
        <CountLine shown={shown.length} total={expenses.length} cents={sumCents(shown.map((e) => e.amount_cents))} />
      )}
      {body}
    </SectionCard>
  );
}

/* ---- Delete ------------------------------------------------------------- */

/**
 * The confirm before deleting an entry. A deleted expense's refunds stay, unlinked.
 * @param props - The entry (null keeps it closed), and `onDone`, called on Cancel and after the
 *   delete.
 * @returns The dialog.
 */
function ConfirmDelete({ target, onDone }: { target: Target | null; onDone: () => void }) {
  const { deleteExpense, deleteIncome } = useEntryMutations();
  const sources = useIncomeSources();
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(target);
  const mutation = target?.kind === "income" ? deleteIncome : deleteExpense;

  if (seen !== target) {
    setSeen(target);
    setError(null);
  }

  /** Deletes the entry. A failure shows in the dialog, which stays open. */
  async function confirm() {
    if (!target) return;
    setError(null);
    try {
      await mutation.mutateAsync(target.item.id);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  let copy = { title: "", body: "", extra: undefined as string | undefined, confirmLabel: "Delete" };
  if (target?.kind === "expense") {
    const e = target.item;
    const kind = e.amount_cents < 0 ? "refund" : "expense";
    copy = {
      title: `Delete this ${kind}?`,
      body: `${e.merchant.name} · ${formatShortDate(e.date)} · ${formatCents(e.amount_cents)}. This can’t be undone.`,
      extra: e.refunded_total_cents < 0 ? "Its refunds stay, but they will no longer be linked to it." : undefined,
      confirmLabel: `Delete ${kind}`,
    };
  } else if (target?.kind === "income") {
    const e = target.item;
    const source = sources.data?.find((s) => s.id === e.income_source_id)?.name ?? "Income";
    copy = {
      title: "Delete this income entry?",
      body: `${source}${e.note ? ` · ${e.note}` : ""} · ${formatShortDate(e.date)} · ${formatCents(e.net_cents)} net. This can’t be undone.`,
      extra: undefined,
      confirmLabel: "Delete income entry",
    };
  }

  return (
    <DeleteDialog
      open={target !== null}
      {...copy}
      pending={mutation.isPending}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onDone}
    />
  );
}
