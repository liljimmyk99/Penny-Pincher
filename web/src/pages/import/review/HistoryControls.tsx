import { History, Redo2, Undo2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ImportEditHistory } from "../../../api";

const ACTION: Record<string, string> = { edit: "Edit", skip: "Skip", restore: "Restore", revert: "Revert to file" };

/**
 * Undo and Redo, and a side sheet listing the steps (latest marked). Redo is enabled only after an undo.
 * @param props - The history (undefined until it loads), whether an action is running, and the two
 *   actions.
 * @returns The buttons and the sheet.
 */
export function HistoryControls({
  history,
  busy,
  onUndo,
  onRedo,
}: {
  history: ImportEditHistory | undefined;
  busy: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const [open, setOpen] = useState(false);
  const items = history?.items ?? [];
  const latest = items.find((s) => !s.undone)?.id;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy || !history?.can_undo} onClick={onUndo}>
          <Undo2 aria-hidden="true" />
          Undo
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || !history?.can_redo} onClick={onRedo}>
          <Redo2 aria-hidden="true" />
          Redo
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <History aria-hidden="true" />
          History
        </Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Edit history</SheetTitle>
            <SheetDescription>Steps taken in this review, newest first.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 overflow-auto px-4 pb-4">
            {items.length === 0 && <p className="m-0 text-sm text-muted-foreground">No edits yet.</p>}
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {items.map((s) => (
                <li
                  key={s.id}
                  className={`flex flex-col gap-0.5 rounded-md border border-solid border-border p-3 text-sm ${s.undone ? "opacity-60" : ""}`}
                >
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {ACTION[s.action] ?? s.action}
                    {s.id === latest && <Badge variant="selected">Latest</Badge>}
                    {s.undone && <Badge variant="secondary">Undone</Badge>}
                  </span>
                  <span className="text-muted-foreground">
                    {s.rows_changed} {s.rows_changed === 1 ? "row" : "rows"} changed
                    {s.fields.length > 0 && ` · ${s.fields.join(", ")}`}
                  </span>
                  <time className="text-xs text-muted-foreground" dateTime={s.created_at}>
                    {new Date(s.created_at).toLocaleTimeString()}
                  </time>
                </li>
              ))}
            </ol>
            {history?.trimmed && (
              <p className="m-0 text-xs text-muted-foreground">Older steps were dropped to keep the history short.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
