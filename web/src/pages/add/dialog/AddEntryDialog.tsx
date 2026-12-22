import { useState } from "react";
import { Link } from "react-router";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMobile } from "@/hooks/use-mobile";
import { monthName } from "../../../lib/dates";
import type { AddEntryOptions } from "./AddEntryContext";
import { ExpenseEntryForm } from "./ExpenseEntryForm";
import { IncomeEntryForm } from "./IncomeEntryForm";

type Kind = "expense" | "income";

/**
 * Add one expense, refund or income entry from any screen (#338): a dialog on
 * desktop, a bottom sheet below 768px. The `/add` page stays for batches.
 * @param props - The month new entries are dated in, `YYYY-MM`, `onClose`, and what it opens on.
 * @returns The open dialog or sheet.
 */
export function AddEntryDialog({
  month,
  onClose,
  kind: initialKind = "expense",
  refund = false,
}: { month: string; onClose: () => void } & AddEntryOptions) {
  const isMobile = useIsMobile();
  const [kind, setKind] = useState<Kind>(initialKind);
  const title = "Add entry";
  const description = `Logged in ${monthName(month)}.`;

  const body = (
    <div className="flex flex-col gap-4">
      <ToggleGroup type="single" aria-label="Entry type" value={kind} onValueChange={(v) => v && setKind(v as Kind)} className="w-full">
        <ToggleGroupItem value="expense" className="flex-1">
          Expense
        </ToggleGroupItem>
        <ToggleGroupItem value="income" className="flex-1">
          Income
        </ToggleGroupItem>
      </ToggleGroup>
      {kind === "expense" ? <ExpenseEntryForm month={month} refund={refund} onClose={onClose} /> : <IncomeEntryForm month={month} onClose={onClose} />}
      <Link to={`/add?month=${month}`} onClick={onClose} className="text-sm text-link underline">
        Add several at once
      </Link>
    </div>
  );

  if (isMobile)
    return (
      <Sheet open onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="bottom" className="max-h-[90vh] overflow-auto px-4 pb-6">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[min(560px,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
