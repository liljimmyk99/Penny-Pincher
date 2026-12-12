import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * "N entries selected" with Edit and Clear. A polite live region. On a phone it is a bar fixed
 * to the bottom of the screen (the sheet opens from it).
 */
export function SelectionBar({
  count,
  mobile,
  onEdit,
  onClear,
}: {
  count: number;
  mobile: boolean;
  onEdit: () => void;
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
      <Button type="button" size="sm" disabled={count === 0} onClick={onEdit}>
        Edit selected
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={count === 0} onClick={onClear}>
        Clear selection
      </Button>
    </div>
  );
}
