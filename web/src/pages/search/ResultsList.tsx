import { Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { edgeColumns } from "@/components/tableStyles";
import { cn } from "@/lib/utils";
import { useCategories, usePreferences, type SearchEntry } from "../../api";
import { formatShortDate } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { Highlight } from "./Highlight";
import { entryLabel } from "./labels";
import { isSelected, type Selection } from "./selection";

/** Under an income entry's net: its gross and gross taxable. */
function GrossLine({ e }: { e: SearchEntry }) {
  if (e.type !== "income") return null;
  return (
    <span className="block text-xs font-normal text-muted-foreground">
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
  selection,
  onToggle,
  onTogglePage,
  onEdit,
}: {
  entries: readonly SearchEntry[];
  q: string;
  mobile: boolean;
  selection: Selection;
  onToggle: (e: SearchEntry) => void;
  onTogglePage: () => void;
  onEdit: (e: SearchEntry) => void;
}) {
  const categories = useCategories();
  const flag = usePreferences().data?.show_unconfirmed !== false;
  const categoryName = (id?: string) => (categories.data ?? []).find((c) => c.id === id)?.name ?? "—";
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
          <TableHead scope="col">Date</TableHead>
          <TableHead scope="col">Merchant or source</TableHead>
          <TableHead scope="col">Category</TableHead>
          <TableHead scope="col">Note</TableHead>
          <TableHead scope="col" numeric>Amount</TableHead>
          <TableHead scope="col">Status</TableHead>
          <TableHead scope="col">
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
            <TableCell className="tabular-nums">{formatShortDate(e.date)}</TableCell>
            <TableCell className="max-w-[200px] truncate">
              <Highlight text={e.type === "income" ? (e.income_source_name ?? "") : (e.merchant?.name ?? "")} q={q} />
            </TableCell>
            <TableCell>{e.type === "expense" ? categoryName(e.category_id) : "—"}</TableCell>
            <TableCell className="max-w-[220px] truncate" title={e.note}>
              {e.note ? <Highlight text={e.note} q={q} /> : ""}
            </TableCell>
            <TableCell numeric className={cn(isRefund(e) && "text-refund-text", e.type === "income" && "text-income")}>
              {formatCents(amount(e))}
              <GrossLine e={e} />
            </TableCell>
            <TableCell>
              <Badges e={e} flag={flag} />
            </TableCell>
            <TableCell>
              <Button type="button" size="sm" variant="ghost" aria-label={`Edit ${entryLabel(e)}`} onClick={() => onEdit(e)}>
                <Pencil aria-hidden="true" />
                Edit
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
