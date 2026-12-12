import { CopyCheck, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { edgeColumns } from "@/components/tableStyles";
import { cn } from "@/lib/utils";
import type { ImportReviewRow } from "../../../api";
import { formatShortDate } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import { sheetLabel } from "./helpers";
import { isSelected, rowKey, rowStatusLabel, type Selection } from "./selection";


function amountOf(r: ImportReviewRow): { cents: number | null; extra?: string } {
  if (r.sheet === "expenses") return { cents: r.amount_cents };
  return { cents: r.net_cents, extra: r.gross_cents == null ? undefined : `gross ${formatCents(r.gross_cents)}` };
}

/** The review list (shadcn Table). Status badges carry their text, never colour alone. */
export function RowsTable({
  rows,
  loading,
  selection,
  onToggleRow,
  onTogglePage,
  onEdit,
}: {
  rows: readonly ImportReviewRow[];
  loading: boolean;
  selection: Selection;
  onToggleRow: (row: ImportReviewRow) => void;
  onTogglePage: () => void;
  onEdit: (row: ImportReviewRow) => void;
}) {
  const selectedOnPage = rows.filter((r) => isSelected(selection, r)).length;
  const all = rows.length > 0 && selectedOnPage === rows.length;
  const filterMode = selection.kind === "filter";

  return (
    <Table className={cn("min-w-[860px]", edgeColumns)} aria-busy={loading || undefined}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className="w-10">
            <Checkbox
              aria-label="Select all rows on this page"
              checked={all ? true : selectedOnPage > 0 ? "indeterminate" : false}
              disabled={filterMode || rows.length === 0}
              onCheckedChange={onTogglePage}
            />
          </TableHead>
          <TableHead scope="col">Row</TableHead>
          <TableHead scope="col">Date</TableHead>
          <TableHead scope="col">Category or source</TableHead>
          <TableHead scope="col">Merchant</TableHead>
          <TableHead scope="col" numeric>Amount</TableHead>
          <TableHead scope="col">Note</TableHead>
          <TableHead scope="col">Status</TableHead>
          <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading && rows.length === 0
          ? Array.from({ length: 5 }, (_, i) => (
              <TableRow key={i}>
                <TableCell colSpan={9}>
                  <Skeleton className="h-5 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((r) => {
              const { cents, extra } = amountOf(r);
              const label = `${sheetLabel(r).toLowerCase()} row ${r.row_number}`;
              return (
                <TableRow key={rowKey(r)} data-state={isSelected(selection, r) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${label}`}
                      checked={isSelected(selection, r)}
                      disabled={filterMode}
                      onCheckedChange={() => onToggleRow(r)}
                    />
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {sheetLabel(r)} · {r.row_number}
                  </TableCell>
                  <TableCell className="tabular-nums">{r.date ? formatShortDate(r.date) : "—"}</TableCell>
                  <TableCell>{r.category ?? r.source ?? "—"}</TableCell>
                  <TableCell className="max-w-[160px] truncate" title={r.merchant ?? undefined}>
                    {r.merchant ?? "—"}
                  </TableCell>
                  <TableCell numeric className={cn(cents != null && cents < 0 && "text-refund-text")}>
                    {cents == null ? "—" : formatCents(cents)}
                    {extra && <span className="block text-xs text-muted-foreground">{extra}</span>}
                  </TableCell>
                  <TableCell className="max-w-[180px] truncate" title={r.note ?? undefined}>
                    {r.note ?? ""}
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap items-center gap-1">
                      <Badge variant={r.status === "ready" ? "income" : r.status === "problem" ? "destructive" : "secondary"}>
                        {rowStatusLabel(r)}
                      </Badge>
                      {r.edited && <Badge variant="outline">Edited</Badge>}
                      {r.possible_duplicate && (
                        <Badge variant="unconfirmed">
                          <CopyCheck aria-hidden="true" />
                          Possible duplicate
                        </Badge>
                      )}
                    </span>
                    {r.issues.length > 0 && (
                      <span className="sr-only">Problems: {r.issues.map((i) => i.message).join("; ")}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(r)} aria-label={`Edit ${label}`}>
                      <Pencil aria-hidden="true" />
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
      </TableBody>
    </Table>
  );
}
