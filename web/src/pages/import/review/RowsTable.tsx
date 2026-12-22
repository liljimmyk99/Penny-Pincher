import { CopyCheck, Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { edgeColumns } from "@/components/tableStyles";
import { cn } from "@/lib/utils";
import { useCategories, useIncomeSources, type ImportReviewRow, type ImportRowChanges } from "../../../api";
import { formatShortDate, isDate } from "../../../lib/dates";
import { centsToInput, formatCents, parseCents } from "../../../lib/money";
import { sheetLabel } from "./helpers";
import { isSelected, rowKey, rowStatusLabel, type Selection } from "./selection";


/**
 * The figure for the Amount column: an expense's amount, or an income row's net with its gross
 * beside it.
 * @param r - The row.
 * @returns Integer cents, null when the file's value couldn't be read, and the text beside it.
 */
function amountOf(r: ImportReviewRow): { cents: number | null; extra?: string } {
  if (r.sheet === "expenses") return { cents: r.amount_cents };
  return { cents: r.net_cents, extra: r.gross_cents == null ? undefined : `gross ${formatCents(r.gross_cents)}` };
}

type Field = "date" | "category" | "merchant" | "amount" | "note";
type Draft = Partial<Record<Field, string>>;

/**
 * A cell's current value as the text its input starts with.
 * @param r - The row.
 * @param f - The cell.
 * @returns The text; "" when there is no value.
 */
function original(r: ImportReviewRow, f: Field): string {
  switch (f) {
    case "date":
      return r.date ?? "";
    case "category":
      return (r.sheet === "expenses" ? r.category : r.source) ?? "";
    case "merchant":
      return r.merchant ?? "";
    case "amount": {
      const c = r.sheet === "expenses" ? r.amount_cents : r.net_cents;
      return c == null ? "" : centsToInput(c);
    }
    case "note":
      return r.note ?? "";
  }
}

/**
 * Only the fields the user touched, or an error text.
 * An emptied merchant is left as it was, and an emptied note is cleared.
 * @param r - The row as it is now.
 * @param draft - The typed text per cell.
 * @returns The changes for the API (perhaps none), or the error text.
 */
function draftChanges(r: ImportReviewRow, draft: Draft): { changes?: ImportRowChanges; error?: string } {
  const changes: ImportRowChanges = {};
  for (const f of Object.keys(draft) as Field[]) {
    const v = (draft[f] ?? "").trim();
    if (v === original(r, f).trim()) continue;
    if (f === "date") {
      if (!isDate(v)) return { error: "Enter a real date, like 2024-03-05." };
      changes.date = { mode: "exact", date: v };
    } else if (f === "amount") {
      const c = parseCents(v);
      if (c === null) return { error: "Enter an amount as a number, for example 12.50." };
      if (r.sheet === "expenses") changes.amount_cents = c;
      else changes.net_cents = c;
    } else if (f === "category") {
      if (r.sheet === "expenses") changes.category = v;
      else changes.source = v;
    } else if (f === "merchant") {
      if (v) changes.merchant = v;
    } else changes.note = v;
  }
  return { changes };
}

/**
 * The review list (shadcn Table). Status badges carry their text, never colour alone.
 * Double-click a cell to edit it (Enter saves, Esc cancels); the Edit button opens the whole row
 * in place, which is how a phone edits.
 * @param props - The page's rows, the selection, and what to do when rows are picked or edited.
 * @returns The table, with placeholder rows while the first page loads.
 */
export function RowsTable({
  rows,
  loading,
  selection,
  onToggleRow,
  onTogglePage,
  onSave,
}: {
  rows: readonly ImportReviewRow[];
  loading: boolean;
  selection: Selection;
  onToggleRow: (row: ImportReviewRow) => void;
  onTogglePage: () => void;
  /** Resolves true when the edit was saved. */
  onSave: (row: ImportReviewRow, changes: ImportRowChanges) => Promise<boolean>;
}) {
  const categories = useCategories();
  const sources = useIncomeSources();
  const [editing, setEditing] = useState<{ key: string; field: Field | "row" } | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());

  /** Leaves editing and drops what was typed. */
  const stop = () => {
    setEditing(null);
    setDraft({});
    setError(null);
  };
  /**
   * Starts editing a cell or the whole row. A skipped row can't be edited.
   * @param r - The row.
   * @param field - The cell, or "row" for all of them.
   */
  const begin = (r: ImportReviewRow, field: Field | "row") => {
    if (r.status === "skipped") return;
    setEditing({ key: rowKey(r), field });
    setDraft({});
    setError(null);
  };
  /**
   * Saves the row being edited. It stays in editing when the text isn't valid or the save failed.
   * @param r - The row.
   */
  async function save(r: ImportReviewRow) {
    const built = draftChanges(r, draft);
    if (built.error) return setError(built.error);
    if (!built.changes || Object.keys(built.changes).length === 0) return stop();
    if (await onSave(r, built.changes)) stop();
  }
  /**
   * Whether a cell shows an input now.
   * @param r - The row.
   * @param f - The cell.
   * @returns True while the cell or its whole row is being edited.
   */
  const isEditing = (r: ImportReviewRow, f: Field) => editing?.key === rowKey(r) && (editing.field === f || editing.field === "row");

  /**
   * A cell: its text, or an input while it is being edited.
   * @param r - The row.
   * @param f - The cell.
   * @param label - The column's name, for the input's accessible name.
   * @param shown - What to show when it isn't being edited.
   * @returns The cell's content.
   */
  function cell(r: ImportReviewRow, f: Field, label: string, shown: ReactNode) {
    if (!isEditing(r, f)) return shown;
    const value = draft[f] ?? original(r, f);
    const props = {
      "aria-label": `${label}, ${sheetLabel(r).toLowerCase()} row ${r.row_number}`,
      value,
      autoFocus: editing?.field === f,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void save(r);
        } else if (e.key === "Escape") stop();
      },
    };
    if (f === "category") {
      const names = (r.sheet === "expenses" ? categories.data : sources.data)?.map((c) => c.name) ?? [];
      return (
        <select
          {...props}
          className="h-9 w-full min-w-28 rounded-md border border-solid border-input bg-card px-2 text-sm"
          onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
        >
          {!names.includes(value) && <option value={value}>{value || "—"}</option>}
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      );
    }
    return (
      <Input
        {...props}
        className="h-9 min-w-24"
        placeholder={f === "date" ? "YYYY-MM-DD" : undefined}
        onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
      />
    );
  }
  /**
   * The props that make a cell editable by double-click.
   * @param r - The row.
   * @param f - The cell.
   * @returns The props to spread on the cell.
   */
  const dbl = (r: ImportReviewRow, f: Field) => ({ onDoubleClick: () => begin(r, f) });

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
                  <TableCell className="tabular-nums" {...dbl(r, "date")}>
                    {cell(r, "date", "Date", r.date ? formatShortDate(r.date) : "—")}
                  </TableCell>
                  <TableCell {...dbl(r, "category")}>{cell(r, "category", "Category or source", r.category ?? r.source ?? "—")}</TableCell>
                  <TableCell className={cn(!isEditing(r, "merchant") && "max-w-[200px]")} {...dbl(r, "merchant")}>
                    {cell(r, "merchant", "Merchant", <span className="block truncate" title={r.merchant ?? undefined}>{r.merchant ?? "—"}</span>)}
                    {r.sheet === "expenses" && r.merchant && r.merchant_match.kind !== "exact" && !kept.has(rowKey(r)) && (
                      <span className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                        isn’t stored yet
                        {r.merchant_match.similar[0] && (
                          <>
                            {" · "}
                            <Button type="button" size="sm" variant="link" className="h-auto min-h-0 p-0 text-xs" onClick={() => void onSave(r, { merchant: r.merchant_match.similar[0] })}>
                              Use {r.merchant_match.similar[0]}
                            </Button>
                            {" / "}
                            <Button type="button" size="sm" variant="link" className="h-auto min-h-0 p-0 text-xs" onClick={() => setKept(new Set(kept).add(rowKey(r)))}>
                              Keep as typed
                            </Button>
                          </>
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell numeric className={cn(cents != null && cents < 0 && "text-refund-text")} {...dbl(r, "amount")}>
                    {cell(r, "amount", "Amount", cents == null ? "—" : formatCents(cents))}
                    {extra && <span className="block text-xs text-muted-foreground">{extra}</span>}
                  </TableCell>
                  <TableCell className={cn(!isEditing(r, "note") && "max-w-[180px] truncate")} title={r.note ?? undefined} {...dbl(r, "note")}>
                    {cell(r, "note", "Note", r.note ?? "")}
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
                    {editing?.key === rowKey(r) ? (
                      <span className="flex flex-col items-start gap-1">
                        <span className="flex gap-1">
                          <Button type="button" size="sm" onClick={() => void save(r)} aria-label={`Save ${label}`}>
                            Save
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={stop} aria-label={`Cancel editing ${label}`}>
                            Cancel
                          </Button>
                        </span>
                        {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
                      </span>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" onClick={() => begin(r, "row")} aria-label={`Edit ${label}`}>
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
      </TableBody>
    </Table>
  );
}
