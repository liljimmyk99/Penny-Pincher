import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EditFocus = "merchant" | "category" | "date" | "note";

const ACTIONS: { focus: EditFocus; label: string }[] = [
  { focus: "merchant", label: "Edit merchant" },
  { focus: "category", label: "Edit category" },
  { focus: "date", label: "Set date or day" },
  { focus: "note", label: "Edit note" },
];

/**
 * "N entries selected" with the edit actions, Delete and Clear. The edit actions open the bulk edit dialog, at
 * the field they name; a phone gets one Edit button. A polite live region. On a phone it is a bar
 * fixed to the bottom of the screen.
 * @param props - The number of entries selected and the actions. `onEdit` gets no field on a phone.
 * @returns The bar.
 */
export function SelectionBar({
  count,
  mobile,
  onEdit,
  onDelete,
  onClear,
}: {
  count: number;
  mobile: boolean;
  onEdit: (focus?: EditFocus) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-lg border border-solid border-border bg-muted px-4 py-2",
        mobile && "fixed inset-x-3 bottom-3 z-30 shadow-lg",
      )}
    >
      <p role="status" aria-live="polite" className="m-0 mr-auto text-sm font-semibold">
        {count > 0 ? `${count} ${count === 1 ? "entry" : "entries"} selected` : "No entries selected"}
      </p>
      {mobile ? (
        <Button type="button" size="sm" disabled={count === 0} onClick={() => onEdit()}>
          Edit
        </Button>
      ) : (
        ACTIONS.map((a) => (
          <Button key={a.focus} type="button" size="sm" variant="outline" disabled={count === 0} onClick={() => onEdit(a.focus)}>
            {a.label}
          </Button>
        ))
      )}
      <Button type="button" size="sm" variant="destructive" disabled={count === 0} onClick={onDelete}>
        Delete
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={count === 0} onClick={onClear}>
        Clear selection
      </Button>
    </div>
  );
}
