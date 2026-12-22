import { useId, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, errorMessage, useDeleteAllData, type Schemas } from "../../../api";
import { ErrorAlert } from "../../../components/LoadError";
import { SectionCard } from "../../../components/SectionCard";
import { formatCount } from "../../../lib/format";
import { toast } from "../../../lib/toast";

const WORD = "DELETE";

/**
 * "12 expenses, 3 income entries and 1 template".
 * @param r - How many of each the server deleted.
 * @returns The toast's sentence. Kinds with none are left out.
 */
function summary(r: Schemas["DeleteAllDataResult"]) {
  const parts = [
    [r.expenses, "expense", "expenses"],
    [r.income_entries, "income entry", "income entries"],
    [r.templates, "template", "templates"],
    [r.merchants, "merchant", "merchants"],
    [r.imports, "import", "imports"],
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${formatCount(n)} ${n === 1 ? one : many}`);
  if (said.length === 0) return "There was nothing to delete.";
  const list = said.length === 1 ? said[0] : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
  return `Deleted ${list}.`;
}

/**
 * Settings › Data › Danger zone (root §6.15): "Delete all data" behind a
 * confirm that needs the word DELETE typed. Login, categories, income
 * sources and settings stay.
 * @returns The card and its confirm.
 */
export function DangerZone() {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const del = useDeleteAllData();
  const fieldId = useId();
  const ready = typed === WORD;

  /** Closes the confirm and clears the typed word and any error. */
  function close() {
    setOpen(false);
    setTyped("");
    del.reset();
  }

  const error = del.error
    ? del.error instanceof ApiError && del.error.code === "import_in_progress"
      ? "An import is running. Cancel it or wait for it to finish, then try again."
      : errorMessage(del.error)
    : null;

  return (
    <SectionCard
      title={<span className="text-danger-alert-foreground">Danger zone</span>}
      description="These actions can’t be undone."
      className="border-danger-alert-line"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-danger-alert-line/60 pt-4">
        <div className="max-w-[520px]">
          <p className="m-0 text-sm font-semibold">Delete all data</p>
          <p className="m-0 text-[13px] text-muted-foreground">
            Removes every expense, income entry, template, merchant and import from your account. Your login, categories
            and settings stay.
          </p>
        </div>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          Delete all data
        </Button>
      </div>

      <AlertDialog open={open} onOpenChange={(next) => !next && !del.isPending && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlertIcon />
            </AlertDialogMedia>
            <div className="flex min-w-0 flex-col gap-2">
              <AlertDialogTitle>Delete all data?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes every expense, income entry, template, merchant and import batch. Export first
                if you might want it back.
              </AlertDialogDescription>
            </div>
          </AlertDialogHeader>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) submit();
            }}
          >
            <Label htmlFor={fieldId}>
              Type <b>{WORD}</b> to confirm
            </Label>
            <Input
              id={fieldId}
              value={typed}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
            />
          </form>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={del.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!ready || del.isPending}
              onClick={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {del.isPending ? "Deleting…" : "Delete everything"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );

  /** Deletes everything, then closes and says what was removed. A failure shows in the dialog. */
  function submit() {
    del.mutate(typed, {
      onSuccess: (result) => {
        close();
        toast(summary(result));
      },
    });
  }
}
