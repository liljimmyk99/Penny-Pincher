import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/SectionCard";
import { StatusLine } from "@/components/StatusLine";
import { LoadError } from "@/components/LoadError";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  errorMessage,
  useBulkEditActions,
  useSearch,
  type BulkEditResult,
  type SearchEntry,
  type SearchFilter,
} from "../../api";
import { toast } from "../../lib/toast";
import { Page } from "../Page";
import { EditExpenseDialog } from "../transactions/EditExpenseDialog";
import { EditIncomeDialog } from "../transactions/EditIncomeDialog";
import { BulkEditDialog } from "./BulkEditDialog";
import { EditHistory } from "./EditHistory";
import { filterFromParams, paramsFromFilter } from "./filters";
import { MerchantsStrip } from "./MerchantsStrip";
import { ResultsList } from "./ResultsList";
import { SearchFilters } from "./SearchFilters";
import {
  EMPTY_SELECTION,
  selectAllMatching,
  selectionCount,
  togglePage,
  toggleEntry,
  type Selection,
} from "./selection";
import { SelectionBar } from "./SelectionBar";

/** The most entries one "all matching" edit changes (the API's limit). */
const MAX_MATCHING = 20000;

/**
 * Global search (#295, root §6.16): the text and filters are in the URL; results can be selected,
 * edited in bulk with a preview, and the edit undone from a toast or the edit history.
 */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const mobile = useIsMobile();
  const filter = useMemo(() => filterFromParams(params), [params]);
  const filterKey = params.toString();
  const { undo } = useBulkEditActions();

  const [text, setText] = useState(filter.q ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [bulkEditing, setBulkEditing] = useState(false);
  const [editing, setEditing] = useState<SearchEntry | null>(null);

  const update = useCallback(
    (next: SearchFilter, replace = true) => setParams(paramsFromFilter(next), { replace }),
    [setParams],
  );

  // Typing waits a moment before it changes the URL (and runs the search).
  useEffect(() => {
    const q = text.trim();
    if (q === (filter.q ?? "")) return;
    const id = setTimeout(() => update({ ...filter, q: q || undefined }), 250);
    return () => clearTimeout(id);
  }, [text, filter, update]);

  // Back, forward or a merchant's Filter button changes the URL's text.
  const urlQ = filter.q ?? "";
  const [seenQ, setSeenQ] = useState(urlQ);
  if (seenQ !== urlQ) {
    setSeenQ(urlQ);
    setText((t) => (t.trim() === urlQ ? t : urlQ));
  }

  // "/" from another screen lands here with the box focused.
  useEffect(() => {
    if ((location.state as { focus?: boolean } | null)?.focus) inputRef.current?.focus();
  }, [location.state, location.key]);

  // A different search or filter starts a fresh selection.
  const lastKey = useRef(filterKey);
  useEffect(() => {
    if (lastKey.current === filterKey) return;
    lastKey.current = filterKey;
    setSelection(EMPTY_SELECTION);
  }, [filterKey]);

  const search = useSearch(filter);
  const pages = search.data?.pages ?? [];
  const entries = pages.flatMap((p) => p.items);
  const first = pages[0];
  const counts = first?.counts;
  const matching = counts ? (filter.type === "expense" ? counts.expenses : filter.type === "income" ? counts.income : counts.total) : 0;
  const kinds = filter.type
    ? [filter.type]
    : counts
      ? [...(counts.expenses > 0 ? (["expense"] as const) : []), ...(counts.income > 0 ? (["income"] as const) : [])]
      : [];

  const pageSelected = entries.length > 0 && selection.kind === "rows" && entries.every((e) => selection.rows.has(`${e.type}:${e.id}`));
  const canSelectAll = pageSelected && matching > selectionCount(selection) && matching <= MAX_MATCHING;
  const count = selectionCount(selection);
  const spansMonths =
    selection.kind === "filter"
      ? selection.filter.year == null || selection.filter.month == null
      : new Set(entries.filter((e) => selection.rows.has(`${e.type}:${e.id}`)).map((e) => e.date.slice(0, 7))).size > 1;

  function applied(result: BulkEditResult) {
    setSelection(EMPTY_SELECTION);
    if (!result.batch) {
      toast("Nothing changed: every entry already had these values.");
      return;
    }
    const id = result.batch.id;
    toast(`Updated ${result.changed} ${result.changed === 1 ? "entry" : "entries"}`, {
      action: {
        label: "Undo",
        onClick: () => {
          undo.mutateAsync(id).then(
            (r) =>
              toast(`Undid the edit: ${r.restored} restored${r.skipped > 0 ? `, ${r.skipped} skipped` : ""}`),
            (err: unknown) => toast.error(errorMessage(err)),
          );
        },
      },
    });
  }

  const hasQuery = Object.keys(filter).length > 0;
  let body;
  if (search.isPending && search.fetchStatus !== "idle") body = <StatusLine>Searching…</StatusLine>;
  else if (search.isError)
    body = <LoadError message={`Couldn’t search. ${errorMessage(search.error)}`} onRetry={() => void search.refetch()} />;
  else if (entries.length === 0)
    body = <StatusLine>{hasQuery ? "No entries match this search." : "No entries yet."}</StatusLine>;
  else
    body = (
      <>
        {canSelectAll && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-4 py-2 text-sm">
            <span>All {entries.length} on this page are selected.</span>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => setSelection(selectAllMatching(filter, matching, kinds))}
            >
              Select all {matching} matching
            </Button>
          </div>
        )}
        {selection.kind === "filter" && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-4 py-2 text-sm">
            <span>All {selection.count} matching entries are selected.</span>
            <Button type="button" variant="link" className="h-auto p-0" onClick={() => setSelection(EMPTY_SELECTION)}>
              Clear selection
            </Button>
          </div>
        )}
        {pageSelected && matching > MAX_MATCHING && (
          <p className="m-0 text-sm text-muted-foreground">
            Too many entries match to edit them all at once (the limit is {MAX_MATCHING.toLocaleString()}). Narrow the search.
          </p>
        )}
        <ResultsList
          entries={entries}
          q={filter.q ?? ""}
          mobile={mobile}
          selection={selection}
          onToggle={(e) => setSelection((s) => toggleEntry(s, e))}
          onTogglePage={() => setSelection((s) => togglePage(s, entries))}
          onEdit={setEditing}
        />
        {search.hasNextPage && (
          <Button type="button" variant="outline" className="self-center" disabled={search.isFetchingNextPage} onClick={() => void search.fetchNextPage()}>
            {search.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        )}
      </>
    );

  return (
    <Page title="Search" eyebrow="Find and edit entries" actions={<EditHistory />}>
      <form role="search" className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="search-q"
            ref={inputRef}
            type="search"
            aria-label="Search entries"
            placeholder="Search merchants, sources and notes"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <SearchFilters filter={filter} onChange={(f) => update({ ...f, q: filter.q })} />
      </form>
      <p role="status" aria-live="polite" className="m-0 text-sm text-muted-foreground">
        {counts
          ? `${counts.total} ${counts.total === 1 ? "result" : "results"} · ${counts.expenses} expenses · ${counts.income} income`
          : ""}
      </p>
      {first && (
        <MerchantsStrip
          merchants={first.merchants}
          active={filter.q ?? ""}
          onFilter={(name) => {
            setText(name);
            update({ ...filter, q: name });
          }}
        />
      )}
      {count > 0 && (
        <SelectionBar
          count={count}
          mobile={mobile}
          onEdit={() => setBulkEditing(true)}
          onClear={() => setSelection(EMPTY_SELECTION)}
        />
      )}
      <SectionCard title="Results" flush>
        <div className="flex flex-col gap-3 px-5 pb-1">{body}</div>
      </SectionCard>
      {bulkEditing && (
        <BulkEditDialog
          selection={selection}
          spansMonths={spansMonths}
          mobile={mobile}
          onClose={() => setBulkEditing(false)}
          onApplied={applied}
        />
      )}
      {editing?.type === "expense" && (
        <EditExpenseDialog
          key={editing.id}
          expense={{
            id: editing.id,
            date: editing.date,
            merchant: editing.merchant!,
            category_id: editing.category_id!,
            amount_cents: editing.amount_cents!,
            note: editing.note ?? null,
            refunded_expense_id: editing.refunded_expense_id ?? null,
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.type === "income" && (
        <EditIncomeDialog
          key={editing.id}
          entry={{
            id: editing.id,
            income_source_id: editing.income_source_id!,
            date: editing.date,
            note: editing.note ?? null,
            gross_cents: editing.gross_cents!,
            gross_taxable_cents: editing.gross_taxable_cents!,
            net_cents: editing.net_cents!,
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}
