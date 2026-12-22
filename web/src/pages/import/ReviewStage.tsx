import { Download, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { SectionCard } from "@/components/SectionCard";
import { StatTile, TileRow } from "@/components/StatTile";
import { edgeColumns } from "@/components/tableStyles";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  ApiError,
  errorMessage,
  importQueryKey,
  REVIEW_PAGE_SIZE,
  useAllImportRows,
  useDownloadImportProblems,
  useImportEdits,
  useImportMutations,
  useImportReviewActions,
  useImportRows,
  type ImportEditResult,
  type ImportRecord,
  type ImportReviewRow,
  type ImportRowChanges,
  type ImportRowFilter,
} from "../../api";
import { useQueryClient, type MutateOptions } from "@tanstack/react-query";
import { EditRowsDialog, type EditField } from "./review/EditRowsDialog";
import { HistoryControls } from "./review/HistoryControls";
import { MerchantsToCheck } from "./review/MerchantsToCheck";
import { RowFilters } from "./review/RowFilters";
import { RowsTable } from "./review/RowsTable";
import { filterRows, type ReviewView } from "./review/helpers";
import { SelectionBar } from "./review/SelectionBar";
import {
  EMPTY_SELECTION,
  selectAllMatching,
  selectionCount,
  toggleRow,
  togglePage,
  toTarget,
  type Selection,
} from "./review/selection";
import { formatMonth } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { ISSUE_TEXT, MAX_SHOWN, uploadErrorText, XLSX_ACCEPT } from "./hints";
import { ErrorLine, Footer } from "./parts";

/**
 * The review of an uploaded file: its figures, the rows to check and edit, the problems by type,
 * and the Import button. Nothing is saved as an entry here.
 * @param props - The import, and what to do when it is discarded, replaced by a fixed file or
 *   started.
 * @returns The stage.
 */
export function ReviewStage({
  record,
  onDiscarded,
  onReplaced,
  onStarted,
}: {
  record: ImportRecord;
  onDiscarded: () => void;
  onReplaced: (next: ImportRecord) => void;
  onStarted: () => void;
}) {
  const { upload, start, discard } = useImportMutations();
  const problems = useDownloadImportProblems();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  const actions = useImportReviewActions(record.id);
  const history = useImportEdits(record.id);
  const [filter, setFilter] = useState<ImportRowFilter>({});
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [announcement, setAnnouncement] = useState("");
  const [dialog, setDialog] = useState<{ selection: Selection; row?: ImportReviewRow; focus?: EditField } | null>(null);
  const [view, setView] = useState<ReviewView>("all");
  // Only Needs attention and Skipped are server filters; Possible duplicates and Edited are cut from every row.
  const clientView = view === "duplicates" || view === "edited";
  const all = useAllImportRows(record.id, {});
  const serverRows = useImportRows(
    record.id,
    { ...filter, status: view === "problem" ? "problem" : view === "skipped" ? "skipped" : undefined },
    page,
    REVIEW_PAGE_SIZE,
    !clientView,
  );
  const matching = clientView ? filterRows(all.data ?? [], view, filter) : [];
  const rows = clientView
    ? {
        isError: all.isError,
        error: all.error,
        isPending: all.isPending,
        isPlaceholderData: false,
        isSuccess: all.isSuccess,
        refetch: all.refetch,
        data: { items: matching.slice((page - 1) * REVIEW_PAGE_SIZE, page * REVIEW_PAGE_SIZE), total: matching.length },
      }
    : serverRows;
  const duplicates = (all.data ?? []).filter((r) => r.possible_duplicate).length;
  const total = rows.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE));
  const count = selectionCount(selection);
  const busy = actions.skip.isPending || actions.restore.isPending || actions.revert.isPending || actions.undo.isPending || actions.redo.isPending || actions.edit.isPending;
  const actionError = [actions.skip, actions.restore, actions.revert, actions.undo, actions.redo, actions.edit].find((m) => m.isError)?.error;

  /**
   * Applies new filters. It goes back to page 1 and clears the selection.
   * @param next - The filters.
   */
  function changeFilter(next: ImportRowFilter) {
    setFilter(next);
    setPage(1);
    setSelection(EMPTY_SELECTION);
  }
  /**
   * Switches the quick view. It goes back to page 1 and clears the selection.
   * @param next - The view.
   */
  function changeView(next: ReviewView) {
    setView(next);
    setPage(1);
    setSelection(EMPTY_SELECTION);
  }
  /**
   * Saves an edit made in the table. When the import is no longer in review it is fetched again, so
   * the page follows.
   * @param r - The row.
   * @param changes - The fields to change.
   * @returns Whether it was saved.
   */
  async function saveRow(r: ImportReviewRow, changes: ImportRowChanges) {
    reset();
    try {
      await actions.edit.mutateAsync({ target: { rows: [{ sheet: r.sheet, row_number: r.row_number }] }, changes });
      setAnnouncement(`Updated ${r.sheet} row ${r.row_number}.`);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "import_wrong_status") void qc.invalidateQueries({ queryKey: importQueryKey(record.id) });
      return false;
    }
  }
  /** Clears the last errors of every action except edit. */
  function reset() {
    for (const m of [actions.skip, actions.restore, actions.revert, actions.undo, actions.redo]) m.reset();
  }
  /**
   * Runs a review action. On success it announces the result and clears the selection.
   * A 409 means the import is no longer in review: refetch it so the page follows the server.
   * @param start - Starts the action with the callbacks it is given.
   * @param verb - What was done, for the announcement ("Skipped").
   */
  function run(start: (opts: MutateOptions<ImportEditResult, Error, never>) => void, verb: string) {
    reset();
    start({
      onSuccess: (r) => {
        setAnnouncement(`${verb} ${r.changed} ${r.changed === 1 ? "row" : "rows"}${r.unchanged ? `, ${r.unchanged} unchanged` : ""}.`);
        setSelection(EMPTY_SELECTION);
      },
      onError: (e) => {
        if (e instanceof ApiError && e.code === "import_wrong_status") void qc.invalidateQueries({ queryKey: importQueryKey(record.id) });
      },
    });
  }
  const years = record.years.map((y) => y.year);
  /**
   * Opens the edit dialog on every listed row with one of the two "unknown" problems. Only the
   * problems the import lists are included, which can be fewer than the file has.
   * @param code - The problem, which decides the field that gets the focus.
   * @param issues - Its problems.
   */
  const mapTo = (code: "unknown_category" | "unknown_income_source", issues: ImportRecord["issues"]) => {
    const seen = new Map<string, { sheet: "expenses" | "income"; row_number: number }>();
    for (const i of issues) seen.set(`${i.sheet}:${i.row}`, { sheet: i.sheet, row_number: i.row });
    setDialog({ selection: { kind: "rows", rows: seen }, focus: code === "unknown_category" ? "category" : "source" });
  };

  const found = record.rows_ready + record.rows_with_problems;
  const range =
    record.first_month && record.last_month
      ? record.first_month === record.last_month
        ? formatMonth(record.first_month)
        : `${formatMonth(record.first_month)} – ${formatMonth(record.last_month)}`
      : "—";

  const groups = new Map<string, ImportRecord["issues"]>();
  for (const issue of record.issues) groups.set(issue.code, [...(groups.get(issue.code) ?? []), issue]);

  /**
   * Uploads a fixed file as a new import. The current one is discarded only after that worked.
   * @param file - The file chosen, or undefined when the picker was closed.
   */
  function replace(file: File | undefined) {
    if (!file) return;
    setError(null);
    upload.mutate(file, {
      onSuccess: (next) => {
        // The old review is superseded; drop it so it doesn't linger in the history.
        discard.mutate(record.id);
        onReplaced(next);
      },
      onError: (err) => setError(uploadErrorText(err)),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <strong className="font-semibold">{record.file_name}</strong>
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-10 px-1"
          disabled={discard.isPending}
          onClick={() => discard.mutate(record.id, { onSuccess: onDiscarded, onError: (e) => setError(errorMessage(e)) })}
        >
          Choose a different file
        </Button>
      </div>

      <TileRow label="File summary">
        <StatTile label="Entries found" value={String(found)} />
        <StatTile label="Date range" value={range} />
        {record.rows_skipped > 0 && <StatTile label="Skipped" value={String(record.rows_skipped)} />}
        <StatTile label="Ready" value={String(record.rows_ready)} />
        <StatTile
          label="Need attention"
          value={String(record.rows_with_problems)}
          tone={record.rows_with_problems > 0 ? "worse" : "default"}
        />
        <StatTile label="Possible duplicates" value={all.isSuccess ? String(duplicates) : "—"} />
      </TileRow>

      {record.months_with_existing_entries.length > 0 && (
        <Alert role="note" className="border-unconfirmed-pill bg-unconfirmed-tint text-foreground">
          <TriangleAlert aria-hidden="true" className="text-unconfirmed-text" />
          <AlertDescription className="text-foreground">
            <p className="m-0">
              <strong className="font-semibold">Some months already have entries.</strong> Imported entries are added
              alongside them, not replaced:{" "}
              {record.months_with_existing_entries
                .map((m) => `${formatMonth(m.month)} (${m.existing_entries} existing)`)
                .join(", ")}
              .
            </p>
          </AlertDescription>
        </Alert>
      )}

      <SectionCard title="By year" flush>
        <Table className={cn("min-w-[520px]", edgeColumns)} container={{ tabIndex: 0, role: "region", "aria-label": "By year" }}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col">Year</TableHead>
              <TableHead scope="col" numeric>Months</TableHead>
              <TableHead scope="col" numeric>Expenses</TableHead>
              <TableHead scope="col" numeric>Income</TableHead>
              <TableHead scope="col" numeric>Spent</TableHead>
              <TableHead scope="col" numeric>Problems</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {record.years.map((y) => (
              <TableRow key={y.year}>
                <TableHead scope="row" className="font-semibold text-foreground">
                  {y.year}
                </TableHead>
                <TableCell numeric>{y.months}</TableCell>
                <TableCell numeric>{y.expense_rows}</TableCell>
                <TableCell numeric>{y.income_rows}</TableCell>
                <TableCell numeric>{formatCents(y.spent_cents)}</TableCell>
                <TableCell numeric className={cn(y.rows_with_problems > 0 && "font-semibold text-worse")}>
                  {y.rows_with_problems}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      <MerchantsToCheck importId={record.id} onDone={setAnnouncement} />

      <SectionCard title="Transactions" contentClassName="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RowFilters filter={filter} view={view} years={years} onChange={changeFilter} onView={changeView} />
          <HistoryControls
            history={history.data}
            busy={busy}
            onUndo={() => run((o) => actions.undo.mutate(undefined, o as never), "Undid a step, changing")}
            onRedo={() => run((o) => actions.redo.mutate(undefined, o as never), "Redid a step, changing")}
          />
        </div>
        {(count > 0 || announcement) && (
          <SelectionBar
            count={count}
            busy={busy}
            announcement={announcement}
            onEdit={(focus) => setDialog({ selection, focus })}
            onSkip={() => run((o) => actions.skip.mutate(toTarget(selection), o as never), "Skipped")}
            onRestore={() => run((o) => actions.restore.mutate(toTarget(selection), o as never), "Restored")}
            onRevert={() => run((o) => actions.revert.mutate(toTarget(selection), o as never), "Reverted")}
            onClear={() => setSelection(EMPTY_SELECTION)}
          />
        )}
        {!clientView && selection.kind === "rows" && count > 0 && count === rows.data?.items.length && total > count && (
          <p className="m-0 text-sm">
            All {count} rows on this page are selected.{" "}
            <Button type="button" variant="link" className="h-auto min-h-10 px-1" onClick={() => setSelection(selectAllMatching(filter, total))}>
              Select all {total} rows matching these filters
            </Button>
          </p>
        )}
        {selection.kind === "filter" && (
          <p className="m-0 text-sm">All {selection.count} rows matching these filters are selected.</p>
        )}
        {rows.isError ? (
          <ErrorLine>
            {errorMessage(rows.error)}{" "}
            <Button type="button" variant="link" className="h-auto px-1" onClick={() => void rows.refetch()}>
              Try again
            </Button>
          </ErrorLine>
        ) : rows.isSuccess && rows.data.items.length === 0 ? (
          <p className="m-0 text-sm text-muted-foreground">No rows match these filters.</p>
        ) : (
          <RowsTable
              rows={rows.data?.items ?? []}
              loading={rows.isPending || rows.isPlaceholderData}
              selection={selection}
              onToggleRow={(r) => setSelection((s) => toggleRow(s, r))}
              onTogglePage={() => setSelection((s) => togglePage(s, rows.data?.items ?? []))}
              onSave={saveRow}
            />
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          <span className="mr-auto text-muted-foreground tabular-nums">
            {total} {total === 1 ? "row" : "rows"} · page {page} of {pages}
          </span>
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
        {actionError && <ErrorLine>{errorMessage(actionError)}</ErrorLine>}
      </SectionCard>

      {groups.size > 0 && (
        <SectionCard title="Problems" contentClassName="flex flex-col gap-4">
          {[...groups].map(([code, issues]) => {
            const text = ISSUE_TEXT[code as keyof typeof ISSUE_TEXT];
            return (
              <div key={code} className="flex flex-col gap-1.5 border-x-0 border-t-0 border-b border-solid border-border pb-4">
                <h3 className="m-0 flex items-center gap-2 text-[15px] font-semibold">
                  {text?.title ?? code} <Badge variant="unconfirmed">{issues.length}</Badge>
                </h3>
                {text && <p className="m-0 text-[13px] text-muted-foreground">{text.hint}</p>}
                {(code === "unknown_category" || code === "unknown_income_source") && (
                  <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => mapTo(code, issues)}>
                    Map to…
                  </Button>
                )}
                <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-[13px] tabular-nums">
                  {issues.slice(0, MAX_SHOWN).map((i) => (
                    <li key={`${i.sheet}-${i.row}-${i.column}`}>
                      {i.sheet === "expenses" ? "Expenses" : "Income"} · row {i.row} · {i.column}
                      {i.value ? `: “${i.value}”` : ""}
                    </li>
                  ))}
                </ul>
                {issues.length > MAX_SHOWN && (
                  <p className="m-0 text-[13px] text-muted-foreground">+ {issues.length - MAX_SHOWN} more</p>
                )}
              </div>
            );
          })}
          {record.issues_truncated && (
            <p className="m-0 text-[13px] text-muted-foreground">
              Only the first {record.issues.length} problems are listed. Download the file for all of them.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={problems.isPending}
            onClick={() => problems.mutate(record.id)}
          >
            <Download aria-hidden="true" />
            Download file with problems marked
          </Button>
        </SectionCard>
      )}

      {dialog && (
        <EditRowsDialog
          importId={record.id}
          selection={dialog.selection}
          row={dialog.row}
          focusField={dialog.focus}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setAnnouncement(m);
            setSelection(EMPTY_SELECTION);
          }}
        />
      )}

      {(error || problems.isError || start.isError) && (
        <ErrorLine>{error ?? errorMessage(problems.error ?? start.error)}</ErrorLine>
      )}

      <Footer>
        <span className="mr-auto text-sm text-muted-foreground">Nothing is saved yet.</span>
        <input
          ref={input}
          type="file"
          className="sr-only"
          accept={XLSX_ACCEPT}
          aria-label="Fixed import file"
          tabIndex={-1}
          onChange={(e) => {
            replace(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => input.current?.click()}>
          Upload fixed file
        </Button>
        <Button
          type="button"
          disabled={record.rows_ready === 0 || start.isPending}
          onClick={() => {
            setError(null);
            start.mutate(record.id, { onSuccess: onStarted });
          }}
        >
          Import {record.rows_ready} {record.rows_ready === 1 ? "row" : "rows"}
        </Button>
      </Footer>
    </div>
  );
}
