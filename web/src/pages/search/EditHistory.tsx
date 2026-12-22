import { History, Redo2, Undo2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { LoadError } from "@/components/LoadError";
import { errorMessage, useBulkEditActions, useBulkEdits } from "../../api";
import { formatDateTime } from "../../lib/format";
import { toast } from "../../lib/toast";
import { undoRedoMessage } from "./labels";

/**
 * "Edit history" (a side sheet): the last 50 bulk edits and deletes with Undo for the newest edit that is not
 * undone and Redo for the one undone last. The API refuses any other batch (409).
 * @returns The button and its sheet.
 */
export function EditHistory() {
  const [open, setOpen] = useState(false);
  const history = useBulkEdits();
  const { undo, redo } = useBulkEditActions();
  const items = history.data?.items ?? [];
  const undoId = history.data?.can_undo ? items.find((b) => !b.undone)?.id : undefined;
  const redoId = history.data?.can_redo ? items.find((b) => b.undone)?.id : undefined;
  const busy = undo.isPending || redo.isPending;

  /**
   * Undoes or redoes a batch and says in a toast how many entries it touched.
   * @param kind - Which of the two.
   * @param id - The batch's id.
   */
  async function run(kind: "undo" | "redo", id: string) {
    try {
      const r = await (kind === "undo" ? undo : redo).mutateAsync(id);
      toast(undoRedoMessage(kind, items.find((b) => b.id === id)?.action === "delete", r));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <History aria-hidden="true" />
        Edit history
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Edit history</SheetTitle>
            <SheetDescription>Bulk edits and deletes from search, newest first. Only the latest can be undone.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 overflow-auto px-4 pb-4">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy || !undoId} onClick={() => undoId && void run("undo", undoId)}>
                <Undo2 aria-hidden="true" />
                Undo
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy || !redoId} onClick={() => redoId && void run("redo", redoId)}>
                <Redo2 aria-hidden="true" />
                Redo
              </Button>
            </div>
            {history.isError && (
              <LoadError message={`Couldn’t load the edit history. ${errorMessage(history.error)}`} onRetry={() => void history.refetch()} />
            )}
            {history.isPending && <p className="m-0 text-sm text-muted-foreground">Loading edit history…</p>}
            {history.isSuccess && items.length === 0 && <p className="m-0 text-sm text-muted-foreground">No edits yet.</p>}
            <ol aria-label="Edits" className="m-0 flex list-none flex-col gap-2 p-0">
              {items.map((b) => (
                <li
                  key={b.id}
                  className={`flex flex-col gap-0.5 rounded-md border border-solid border-border p-3 text-sm ${b.undone ? "opacity-60" : ""}`}
                >
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {b.entries_changed} {b.entries_changed === 1 ? "entry" : "entries"} {b.action === "delete" ? "deleted" : "changed"}
                    {b.id === undoId && <Badge variant="selected">Latest</Badge>}
                    {b.undone && <Badge variant="secondary">Undone</Badge>}
                  </span>
                  {b.fields.length > 0 && <span className="text-muted-foreground">{b.fields.join(", ")}</span>}
                  <time className="text-xs text-muted-foreground" dateTime={b.created_at}>
                    {formatDateTime(b.created_at)}
                  </time>
                </li>
              ))}
            </ol>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
