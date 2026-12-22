import { useState } from "react";
import { ErrorAlert } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatMonth, monthName } from "../../lib/dates";
import { plural } from "./preview";

type Mode = "add_missing" | "replace_month";

/**
 * How to apply a template to a month that has entries: add what's missing (default) or replace everything.
 * @param props - The month (`YYYY-MM`), the template's name, how many entries the month has, and
 *   the request's state.
 * @returns The open dialog. Closing is ignored while the copy runs.
 */
export function ApplyModeDialog({
  month,
  template,
  expenses,
  income,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  month: string;
  template: string;
  expenses: number;
  income: number;
  pending: boolean;
  error: string | null;
  onConfirm: (mode: Mode) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<Mode>("add_missing");
  const name = monthName(month);
  const counts = `${plural(expenses, "expense", "expenses")} and ${plural(income, "income entry", "income entries")}`;
  const options = [
    {
      value: "add_missing",
      label: "Add missing items",
      hint: "Recommended. Copies only what the month doesn’t have yet. Nothing is changed or deleted.",
    },
    {
      value: "replace_month",
      label: "Replace the whole month",
      hint: `Deletes all ${counts}, confirmed or not, then copies every item. Undo can restore them.`,
    },
  ];

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onCancel()}>
      <DialogContent className="w-[min(560px,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>{name} already has entries</DialogTitle>
          <DialogDescription>
            {formatMonth(month)} has {counts}. How should “{template}” be applied?
          </DialogDescription>
        </DialogHeader>
        <ToggleGroup
          type="single"
          orientation="vertical"
          aria-label="How to apply"
          value={mode}
          onValueChange={(v) => v && setMode(v as Mode)}
          spacing={2}
          disabled={pending}
          className="w-full flex-col items-stretch"
        >
          {options.map((o) => (
            <ToggleGroupItem
              key={o.value}
              value={o.value}
              variant="outline"
              className="h-auto min-h-11 w-full flex-col items-start gap-1 rounded-md px-3.5 py-2.5 text-left whitespace-normal data-[state=on]:border-ring data-[state=on]:bg-selected data-[state=on]:text-selected-foreground"
            >
              <span className="font-semibold">{o.label}</span>
              <span className="text-[13px] font-normal text-muted-foreground">{o.hint}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" type="button" disabled={pending}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant={mode === "replace_month" ? "destructive" : "default"}
            disabled={pending}
            onClick={() => onConfirm(mode)}
          >
            {pending ? "Copying…" : mode === "replace_month" ? `Replace ${name}` : "Add missing items"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
