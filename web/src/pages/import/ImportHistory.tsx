import { useState } from "react";
import { formatCount, formatDay } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Undo2Icon } from "lucide-react";
import { LoadingSection } from "@/components/LoadingSection";
import { errorMessage, useImportMutations, useImportProgress, useImports, type ImportSummary } from "../../api";
import { DeleteDialog } from "../../components/DeleteDialog";
import { LoadError } from "@/components/LoadError";
import { SectionCard } from "@/components/SectionCard";
import { StatusLine } from "@/components/StatusLine";
import { edgeColumns } from "@/components/tableStyles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const LABEL: Record<ImportSummary["status"], string> = {
  review: "In review",
  running: "Running",
  completed: "Completed",
  cancelled: "Cancelled",
  failed: "Failed",
  undone: "Undone",
  expired: "Expired",
};

const CHIP = {
  review: "selected",
  running: "selected",
  completed: "income",
  cancelled: "secondary",
  failed: "destructive",
  undone: "secondary",
  expired: "secondary",
} as const satisfies Record<ImportSummary["status"], string>;

/**
 * Past imports with their status and Undo batch (root §6.14), on the Import
 * screen. Imports still in review aren't listed.
 * @returns The card, with its confirm dialogs for undoing and cancelling.
 */
export function ImportHistory() {
  const imports = useImports();
  const { undo, cancel } = useImportMutations();
  const [stopping, setStopping] = useState<ImportSummary | null>(null);
  const [target, setTarget] = useState<ImportSummary | null>(null);
  const rows = (imports.data ?? []).filter((i) => i.status !== "review");

  let body;
  if (imports.isPending) body = <LoadingSection label="import history" className="px-5" />;
  else if (imports.isError)
    body = (
      <LoadError
        className="mx-5 w-auto"
        message={`Couldn’t load import history. Past imports are still in your data. Try again to see or undo them. ${errorMessage(imports.error)}`}
        onRetry={() => void imports.refetch()}
      />
    );
  else if (rows.length === 0)
    body = (
      <div className="px-5 py-4 text-center">
        <p className="m-0 font-semibold">No imports yet</p>
        <StatusLine className="mt-1">Bring in past months from your spreadsheet. Each import can be undone as one batch.</StatusLine>
      </div>
    );
  else
    body = (
      <Table aria-label="Recent imports" className={cn("min-w-[680px]", edgeColumns)}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">Date</TableHead>
            <TableHead scope="col">File</TableHead>
            <TableHead scope="col" numeric>
              Rows imported
            </TableHead>
            <TableHead scope="col">Years</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((i) => (
            <TableRow key={i.id}>
              <TableCell className="tabular-nums">{formatDay(i.created_at)}</TableCell>
              <TableHead scope="row" className="font-semibold whitespace-normal text-foreground">
                {i.file_name}
              </TableHead>
              <TableCell numeric>{formatCount(i.entries_imported)}</TableCell>
              <TableCell className="tabular-nums">{years(i)}</TableCell>
              <TableCell>
                <Badge variant={CHIP[i.status]}>{LABEL[i.status]}</Badge>
                {i.status === "running" && <LivePercent id={i.id} total={i.rows_ready} />}
              </TableCell>
              <TableCell className="text-right">
                {i.status === "running" && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`Cancel import ${i.file_name}`} onClick={() => setStopping(i)}>
                    Cancel
                  </Button>
                )}
                {i.status === "completed" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Undo import ${i.file_name}`}
                    onClick={() => setTarget(i)}
                  >
                    Undo import
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <SectionCard title="Recent imports" description="Undo import removes every entry that file added. It can’t be redone." flush>
      {body}
      <DeleteDialog
        open={target !== null}
        icon={Undo2Icon}
        title="Undo this import?"
        body={
          target
            ? `This removes all ${formatCount(target.entries_imported)} ${target.entries_imported === 1 ? "entry" : "entries"} added from ${target.file_name} on ${formatDay(target.created_at)}. Entries you added by hand stay.`
            : ""
        }
        extra="Entries from it that you edited since are removed too."
        confirmLabel="Undo import"
        pending={undo.isPending}
        error={undo.isError ? errorMessage(undo.error) : null}
        onConfirm={() =>
          target &&
          undo.mutate(target.id, {
            onSuccess: () => {
              toast(`Import of ${target.file_name} undone`);
              setTarget(null);
            },
          })
        }
        onCancel={() => {
          setTarget(null);
          undo.reset();
        }}
      />
      <DeleteDialog
        open={stopping !== null}
        title="Cancel this import?"
        body="The import stops and every entry it already added is removed. Nothing from the file stays."
        confirmLabel="Cancel import and remove entries"
        cancelLabel="Keep importing"
        pending={cancel.isPending}
        error={cancel.isError ? errorMessage(cancel.error) : null}
        onConfirm={() => stopping && cancel.mutate(stopping.id, { onSuccess: () => setStopping(null) })}
        onCancel={() => {
          setStopping(null);
          cancel.reset();
        }}
      />
    </SectionCard>
  );
}

/**
 * The years an import covers.
 * @param i - The import.
 * @returns "2023", "2021–2023", or "—" when it has no dates.
 */
function years(i: ImportSummary): string {
  if (!i.first_month || !i.last_month) return "—";
  const a = i.first_month.slice(0, 4);
  const b = i.last_month.slice(0, 4);
  return a === b ? a : `${a}–${b}`;
}

/**
 * Live percent for a running import in the list (same stream as the running stage).
 * @param props - The import's id, and how many rows to expect until the stream says.
 * @returns A whole percent.
 */
function LivePercent({ id, total }: { id: string; total: number }) {
  const p = useImportProgress(id, true);
  const done = p?.rows_done ?? 0;
  const of = p?.rows_total ?? total;
  return <span className="ml-2 text-xs tabular-nums text-muted-foreground">{of > 0 ? Math.min(100, Math.floor((done / of) * 100)) : 0}%</span>;
}
