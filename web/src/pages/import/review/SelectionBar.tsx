import { Button } from "@/components/ui/button";
import type { EditField } from "./EditRowsDialog";

/**
 * "N rows selected" with the bulk actions. The count line is a polite live region,
 * and `announcement` (the last action's result) is read there too.
 * @param props - The number of rows picked, whether an action is running, the last result and the
 *   actions.
 * @returns The bar.
 */
export function SelectionBar({
  count,
  busy,
  announcement,
  onEdit,
  onSkip,
  onRestore,
  onRevert,
  onClear,
}: {
  count: number;
  busy: boolean;
  announcement: string;
  onEdit: (field: EditField) => void;
  onSkip: () => void;
  onRestore: () => void;
  onRevert: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-solid border-border bg-muted px-4 py-2">
      <p role="status" aria-live="polite" className="m-0 mr-auto text-sm font-semibold">
        {count > 0 ? `${count} ${count === 1 ? "row" : "rows"} selected` : "No rows selected"}
        {announcement && <span className="sr-only">. {announcement}</span>}
      </p>
      <Button type="button" size="sm" disabled={count === 0 || busy} onClick={() => onEdit("merchant")}>
        Edit merchant
      </Button>
      <Button type="button" size="sm" disabled={count === 0 || busy} onClick={() => onEdit("category")}>
        Edit category
      </Button>
      <Button type="button" size="sm" disabled={count === 0 || busy} onClick={() => onEdit("date")}>
        Set date or day
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={count === 0 || busy} onClick={onSkip}>
        Skip rows
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={count === 0 || busy} onClick={onRestore}>
        Restore
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={count === 0 || busy} onClick={onRevert}>
        Revert to file
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={count === 0} onClick={onClear}>
        Clear selection
      </Button>
    </div>
  );
}
