import { useState } from "react";
import { Link } from "react-router";
import { Pencil } from "lucide-react";
import { errorMessage, useIncomeSourceMutations, useMonthIncome, type Schemas } from "../../api";
import { EditIncomeDialog, type EditableIncome } from "../transactions/EditIncomeDialog";
import { Input } from "@/components/ui/input";
import { ErrorAlert } from "@/components/LoadError";
import { formatShortDate, monthName } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { formatTaxRate } from "../../lib/taxRate";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { LoadingSection } from "@/components/LoadingSection";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";

type Totals = Schemas["IncomeTotals"];

/**
 * One income source's entries for the month (gross, taxable, net, tax rate)
 * with an "All sources combined" total (web/AGENTS.md "Summary").
 * @param props - The month (`YYYY-MM`), the source with its totals, the totals of all sources, and
 *   `onClose`.
 * @returns The open dialog. Entries can be edited and the source renamed from it, except the
 *   protected one.
 */
export function IncomeDialog({
  month,
  source,
  combined,
  onClose,
}: {
  month: string;
  source: Schemas["MonthlySummary"]["income"]["sources"][number];
  combined: Totals;
  onClose: () => void;
}) {
  const income = useMonthIncome(month);
  const { rename } = useIncomeSourceMutations();
  const [editing, setEditing] = useState<EditableIncome | null>(null);
  const [name, setName] = useState<string | null>(null); // non-null while renaming
  const [renameError, setRenameError] = useState<string | null>(null);
  const entries = (income.data ?? []).filter((e) => e.income_source_id === source.income_source_id);

  return (
    <>
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(720px,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>{source.name}</DialogTitle>
          <DialogDescription>
            Income entries in {monthName(month)}. A source with entries can be renamed but not deleted.
          </DialogDescription>
        </DialogHeader>
        {name === null ? (
          !source.is_protected && (
            <Button variant="outline" className="self-start" onClick={() => setName(source.name)}>
              <Pencil aria-hidden="true" />
              Rename
            </Button>
          )
        ) : (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setRenameError(null);
              rename.mutate(
                { id: source.income_source_id, name: name.trim() },
                { onSuccess: () => setName(null), onError: (err) => setRenameError(errorMessage(err)) },
              );
            }}
          >
            <Input aria-label="Source name" className="w-auto min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <Button type="submit" disabled={rename.isPending || name.trim() === ""}>Save name</Button>
            <Button type="button" variant="outline" onClick={() => setName(null)}>Cancel</Button>
          </form>
        )}
        {renameError && <ErrorAlert>{renameError}</ErrorAlert>}
        {income.isPending && <LoadingSection label="entries" rows={2} />}
        {income.isError && (
          <LoadError message={`Couldn’t load the entries. ${errorMessage(income.error)}`} onRetry={() => void income.refetch()} />
        )}
        {income.isSuccess && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Date</TableHead>
                <TableHead scope="col">Label</TableHead>
                <TableHead scope="col" numeric>Gross</TableHead>
                <TableHead scope="col" numeric>Taxable</TableHead>
                <TableHead scope="col" numeric>Net</TableHead>
                <TableHead scope="col" numeric>Tax rate</TableHead>
                <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{formatShortDate(e.date)}</TableCell>
                  <TableCell>{e.note ?? "—"}</TableCell>
                  <TableCell numeric>{formatCents(e.gross_cents)}</TableCell>
                  <TableCell numeric>{formatCents(e.gross_taxable_cents)}</TableCell>
                  <TableCell numeric>{formatCents(e.net_cents)}</TableCell>
                  <TableCell numeric>{formatTaxRate(e.gross_taxable_cents, e.net_cents)}</TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" aria-label={`Edit ${e.note ?? "entry"} on ${formatShortDate(e.date)}`} onClick={() => setEditing(e)}>
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TotalRow label={source.name} totals={source} />
              <TotalRow label="All sources combined" totals={combined} />
            </TableFooter>
          </Table>
        )}
        <DialogFooter>
          <Button asChild variant="outline">
            <Link to={`/add?month=${month}`} onClick={onClose}>
              Add income
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={`/transactions?month=${month}`} onClick={onClose}>
              Open in Transactions
            </Link>
          </Button>
          <DialogClose asChild>
            <Button>Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {editing && <EditIncomeDialog entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/**
 * A footer row with the four figures. The tax rate is worked out from the totals.
 * @param props - The label and the totals.
 * @returns The row.
 */
function TotalRow({ label, totals }: { label: string; totals: Totals }) {
  return (
    <TableRow>
      <TableHead scope="row" colSpan={2} className="text-foreground">
        {label}
      </TableHead>
      <TableCell numeric>{formatCents(totals.gross_cents)}</TableCell>
      <TableCell numeric>{formatCents(totals.gross_taxable_cents)}</TableCell>
      <TableCell numeric>{formatCents(totals.net_cents)}</TableCell>
      <TableCell numeric>{formatTaxRate(totals.gross_taxable_cents, totals.net_cents)}</TableCell>
      <TableCell />
    </TableRow>
  );
}
