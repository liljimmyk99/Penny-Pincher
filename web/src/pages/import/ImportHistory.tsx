import { useState } from "react";
import { formatCount, formatDay } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Undo2Icon } from "lucide-react";
import { LoadingSection } from "@/components/LoadingSection";
import { errorMessage, useImportMutations, useImports, type ImportSummary } from "../../api";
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
 * Past imports with their status and Undo batch (root §6.14), shared by the
 * Import screen and Settings › Data. Imports still in review aren't listed.
 */
export function ImportHistory() {
  const imports = useImports();
  const { undo } = useImportMutations();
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
      <Table aria-label="Import history" className={cn("min-w-[680px]", edgeColumns)}>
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
              </TableCell>
              <TableCell className="text-right">
                {i.status === "completed" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Undo batch ${i.file_name}`}
                    onClick={() => setTarget(i)}
                  >
                    Undo batch
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <SectionCard title="Import history" description="Undo removes every entry that batch added. It can’t be redone." flush>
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
        confirmLabel="Undo batch"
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
    </SectionCard>
  );
}

function years(i: ImportSummary): string {
  if (!i.first_month || !i.last_month) return "—";
  const a = i.first_month.slice(0, 4);
  const b = i.last_month.slice(0, 4);
  return a === b ? a : `${a}–${b}`;
}
