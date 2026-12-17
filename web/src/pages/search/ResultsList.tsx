import { Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { edgeColumns } from "@/components/tableStyles";
import { SortableHead, SortMenu } from "@/components/SortableHead";
import { cn } from "@/lib/utils";
import { useCategories, usePreferences, type SearchEntry, type SearchSort } from "../../api";
import type { SortState } from "../../lib/sort";
import { SEARCH_COLUMNS } from "./filters";
import { formatShortDate } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { Highlight } from "./Highlight";
import { entryLabel } from "./labels";
import { isSelected, type Selection } from "./selection";

/** Under an income entry's net: its gross and gross taxable. */
function GrossLine({ e }: { e: SearchEntry }) {
  if (e.type !== "income") return null;
  return (
    <span className="block text-xs font-normal whitespace-nowrap text-muted-foreground">
      Gross {formatCents(e.gross_cents ?? 0)} · Taxable {formatCents(e.gross_taxable_cents ?? 0)}
    </span>
  );
}

const isRefund = (e: SearchEntry) => e.type === "expense" && (e.amount_cents ?? 0) < 0;

function Badges({ e, flag }: { e: SearchEntry; flag: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {e.type === "income" && <Badge variant="income">Income</Badge>}
      {isRefund(e) && <Badge variant="refund">Refund</Badge>}
      {flag && !e.confirmed && <Badge variant="unconfirmed">Not confirmed</Badge>}
    </span>
  );
}

/** The results as a table (desktop) or cards (phone). Every row has a labelled checkbox and Edit button. */
export function ResultsList({
  entries,
  q,
  mobile,
  sort,
  onSort,
  selection,
  onToggle,
  onTogglePage,
  onEdit,
}: {
  entries: readonly SearchEntry[];
  q: string;
  mobile: boolean;
  sort: SortState<SearchSort>;
  onSort: (next: SortState<SearchSort>) => void;
  selection: Selection;
  onToggle: (e: SearchEntry) => void;
  onTogglePage: () => void;
  onEdit: (e: SearchEntry) => void;
}) {
  const categories = useCategories();
  const flag = usePreferences().data?.show_unconfirmed !== false;
  const categoryOf = (id?: string) => (categories.data ?? []).find((c) => c.id === id);
  const categoryName = (id?: string) => categoryOf(id)?.name ?? "—";
  const selectedOnPage = entries.filter((e) => isSelected(selection, e)).length;
  const all = entries.length > 0 && selectedOnPage === entries.length;
  const filterMode = selection.kind === "filter";
  const amount = (e: SearchEntry) => (e.type === "income" ? e.net_cents : e.amount_cents) ?? 0;

  if (mobile) {
    return (
      <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Results">
        <li className="flex items-center gap-2 px-1">
          <Checkbox
            id="search-select-page"
            aria-label="Select all results on this page"
            checked={all ? true : selectedOnPage > 0 ? "indeterminate" : false}
            disabled={filterMode}
            onCheckedChange={onTogglePage}
          />
          <label htmlFor="search-select-page" className="text-sm text-muted-foreground">
            Select this page
          </label>
          <SortMenu columns={SEARCH_COLUMNS} sort={sort} onSort={onSort} className="ml-auto w-auto" />
        </li>
        {entries.map((e) => (
          <li
            key={`${e.type}:${e.id}`}
            data-state={isSelected(selection, e) ? "selected" : undefined}
            className="flex gap-3 rounded-lg border border-solid border-border bg-card p-3 data-[state=selected]:border-primary"
          >
            <Checkbox
              aria-label={`Select ${entryLabel(e)}`}
              checked={isSelected(selection, e)}
              disabled={filterMode}
              onCheckedChange={() => onToggle(e)}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-semibold">
                <Highlight text={e.type === "income" ? (e.income_source_name ?? "") : (e.merchant?.name ?? "")} q={q} />
              </span>
              <span className="text-xs text-muted-foreground">
                {formatShortDate(e.date)}
                {e.type === "expense" && ` · ${categoryName(e.category_id)}`}
              </span>
              {e.note && (
                <span className="text-sm text-muted-foreground">
                  <Highlight text={e.note} q={q} />
                </span>
              )}
              <Badges e={e} flag={flag} />
            </div>
            <div className="flex flex-col items-end justify-between">
              <span className={cn("font-semibold tabular-nums", isRefund(e) && "text-refund-text", e.type === "income" && "text-income")}>
                {formatCents(amount(e))}
              </span>
              <GrossLine e={e} />
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${entryLabel(e)}`} onClick={() => onEdit(e)}>
                <Pencil aria-hidden="true" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table className={cn("min-w-[760px]", edgeColumns)}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="w-10">
            <Checkbox
              aria-label="Select all results on this page"
              checked={all ? true : selectedOnPage > 0 ? "indeterminate" : false}
              disabled={filterMode}
              onCheckedChange={onTogglePage}
            />
          </TableHead>
          {SEARCH_COLUMNS.map((column) => (
            <SortableHead key={column.key} column={column} sort={sort} onSort={onSort} numeric={column.kind === "amount"} />
          ))}
          <TableHead scope="col" className="w-12">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((e) => (
          <TableRow
            key={`${e.type}:${e.id}`}
            variant={isRefund(e) ? "refund" : flag && !e.confirmed ? "unconfirmed" : undefined}
            data-state={isSelected(selection, e) ? "selected" : undefined}
          >
            <TableCell>
              <Checkbox
                aria-label={`Select ${entryLabel(e)}`}
                checked={isSelected(selection, e)}
                disabled={filterMode}
                onCheckedChange={() => onToggle(e)}
              />
            </TableCell>
            <TableCell className="text-muted-foreground tabular-nums">{formatShortDate(e.date)}</TableCell>
            {/* The badges ride with the name, as on Transactions: there is no Status column. */}
            <TableCell className="max-w-[280px] whitespace-normal">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="truncate font-medium">
                  <Highlight text={e.type === "income" ? (e.income_source_name ?? "") : (e.merchant?.name ?? "")} q={q} />
                </span>
                <Badges e={e} flag={flag} />
              </span>
            </TableCell>
            <TableCell>
              {e.type === "expense" ? (
                <Badge variant={categoryOf(e.category_id)?.is_saving ? "saving" : "secondary"}>{categoryName(e.category_id)}</Badge>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
            <TableCell className="max-w-[220px] truncate text-muted-foreground" title={e.note}>
              {e.note ? <Highlight text={e.note} q={q} /> : "—"}
            </TableCell>
            <TableCell numeric className={cn("font-medium", isRefund(e) && "text-refund-text", e.type === "income" && "text-income")}>
              {formatCents(amount(e))}
              <GrossLine e={e} />
            </TableCell>
            <TableCell className="text-right">
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${entryLabel(e)}`} onClick={() => onEdit(e)}>
                <Pencil aria-hidden="true" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
