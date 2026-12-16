import { Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { errorMessage, useMonthMutations, type Schemas } from "../../api";
import { DeleteDialog } from "../../components/DeleteDialog";
import { monthName } from "../../lib/dates";
import { toast } from "../../lib/toast";
import { plural } from "./preview";

type Apply = Pick<Schemas["TemplateApply"], "id" | "month" | "template_name" | "restorable">;

// A toast's Undo can outlive the screen that applied, so requests go to the one host in the shell.
let handle: ((apply: Apply) => void) | null = null;

/** Undo a template apply; one that would restore deleted entries asks first. */
export const requestUndo = (apply: Apply) => handle?.(apply);

export function UndoApplyHost() {
  const [apply, setApply] = useState<Apply | null>(null);
  const { undoApply } = useMonthMutations();
  const [error, setError] = useState<string | null>(null);

  async function undo(a: Apply) {
    setError(null);
    try {
      const r = await undoApply.mutateAsync(a.id);
      const restored = r.restored_expense_count + r.restored_income_entry_count;
      const removed = plural(r.removed_expense_count + r.removed_income_entry_count, "copied item", "copied items");
      toast(`Undone · removed ${removed}${restored > 0 ? ` · restored ${plural(restored, "entry", "entries")}` : ""}`);
      setApply(null);
    } catch (err) {
      if (a.restorable) setError(errorMessage(err));
      else {
        toast.error(errorMessage(err));
        setApply(null);
      }
    }
  }

  useEffect(() => {
    // A plain undo only removes unconfirmed copies, so it runs straight away.
    handle = (a) => (a.restorable ? setApply(a) : void undo(a));
    return () => {
      handle = null;
    };
  });

  if (!apply?.restorable) return null;
  const name = monthName(apply.month);
  return (
    <DeleteDialog
      open
      icon={Undo2}
      title={`Undo replacing ${name}?`}
      body={`This removes every entry copied from “${apply.template_name ?? "the template"}”, including ones edited or confirmed since, and restores the entries that were deleted.`}
      extra="Entries you added by hand since are kept."
      confirmLabel="Undo and restore"
      pending={undoApply.isPending}
      error={error}
      onConfirm={() => void undo(apply)}
      onCancel={() => {
        setError(null);
        setApply(null);
      }}
    />
  );
}
