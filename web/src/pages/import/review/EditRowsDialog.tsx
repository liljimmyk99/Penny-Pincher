import { TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/FormField";
import { MerchantCombobox } from "@/components/MerchantCombobox";
import { MoneyInput } from "@/components/MoneyInput";
import { Segmented } from "@/components/Segmented";
import {
  errorMessage,
  useCategories,
  useImportReviewActions,
  useIncomeSources,
  type ImportReviewRow,
  type ImportRowChanges,
} from "../../../api";
import { centsToInput, parseCents } from "../../../lib/money";
import { ErrorLine } from "../parts";
import { dateChange, datePreview, type DateMode } from "./helpers";
import { selectionCount, selectionSheets, targetForSheet, type Selection } from "./selection";

const KEEP = "__keep__";
export type EditField = "category" | "source" | "merchant" | "date";

/**
 * Edit one row or many (#285). Fields stay unchanged unless filled. The API edits one
 * sheet at a time, so a mixed selection can only change Date and Note, sent as one
 * request per sheet.
 * @param props - The import, the rows to edit, the field to focus and what to do afterwards.
 *   `onDone` gets a sentence with the result.
 * @returns The open dialog.
 */
export function EditRowsDialog({
  importId,
  selection,
  row,
  focusField,
  onClose,
  onDone,
}: {
  importId: string;
  selection: Selection;
  /** Set when editing a single row from its Edit button: its values prefill the fields. */
  row?: ImportReviewRow;
  focusField?: EditField;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { edit } = useImportReviewActions(importId);
  const categories = useCategories();
  const sources = useIncomeSources();
  const sheets = selectionSheets(selection);
  const mixed = sheets.length > 1;
  const expenses = sheets.includes("expenses");
  const count = selectionCount(selection);

  const [category, setCategory] = useState(KEEP);
  const [source, setSource] = useState(KEEP);
  const [merchant, setMerchant] = useState(row?.merchant ?? "");
  const [amount, setAmount] = useState(row?.amount_cents != null ? centsToInput(row.amount_cents) : "");
  const [gross, setGross] = useState(row?.gross_cents != null ? centsToInput(row.gross_cents) : "");
  const [taxable, setTaxable] = useState(row?.gross_taxable_cents != null ? centsToInput(row.gross_taxable_cents) : "");
  const [net, setNet] = useState(row?.net_cents != null ? centsToInput(row.net_cents) : "");
  const [note, setNote] = useState(row?.note ?? "");
  const [clearNote, setClearNote] = useState(false);
  const [mode, setMode] = useState<DateMode>("exact");
  const [exact, setExact] = useState(row?.date ?? "");
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);

  /**
   * Reads a money field.
   * @param text - The typed text.
   * @param original - The row's value in integer cents, when a single row is edited.
   * @returns Integer cents, undefined when it is empty or unchanged, or NaN when it isn't an
   *   amount.
   */
  const money = (text: string, original: number | null | undefined) => {
    if (!text.trim()) return undefined;
    const c = parseCents(text);
    return c !== null && c !== original ? c : c === null ? NaN : undefined;
  };

  /**
   * Collects the fields to change. For one row, only those that differ from it.
   * @returns The changes, or what is wrong with the form.
   */
  function build(): { changes?: ImportRowChanges; error?: string } {
    const changes: ImportRowChanges = {};
    const d = dateChange(mode, row && mode === "exact" && exact === row.date ? "" : exact, day);
    if (d.error) return { error: d.error };
    if (d.change) changes.date = d.change;
    if (clearNote) changes.note = "";
    else if (note !== (row?.note ?? "")) changes.note = note;
    if (!mixed) {
      if (expenses) {
        if (category !== KEEP) changes.category = category;
        if (merchant.trim() && merchant.trim() !== (row?.merchant ?? "")) changes.merchant = merchant.trim();
        const a = money(amount, row?.amount_cents);
        if (a !== undefined) changes.amount_cents = a;
      } else {
        if (source !== KEEP) changes.source = source;
        const g = money(gross, row?.gross_cents);
        const t = money(taxable, row?.gross_taxable_cents);
        const n = money(net, row?.net_cents);
        if (g !== undefined) changes.gross_cents = g;
        if (t !== undefined) changes.gross_taxable_cents = t;
        if (n !== undefined) changes.net_cents = n;
      }
    }
    if (Object.values(changes).some((v) => typeof v === "number" && Number.isNaN(v))) {
      return { error: "Enter amounts as numbers, for example 12.50." };
    }
    if (Object.keys(changes).length === 0) return { error: "Fill in at least one field to change." };
    return { changes };
  }

  /**
   * Sends the changes, one request per sheet. If the second one fails, the first has already been
   * applied.
   * @param e - The form's submit event.
   */
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const built = build();
    if (built.error || !built.changes) return setError(built.error ?? null);
    let changed = 0;
    let problems = 0;
    try {
      for (const sheet of sheets) {
        const res = await edit.mutateAsync({ target: targetForSheet(selection, sheet), changes: built.changes });
        changed += res.changed;
        problems += res.still_with_problems;
      }
    } catch (err) {
      return setError(errorMessage(err));
    }
    onDone(`Updated ${changed} ${changed === 1 ? "row" : "rows"}. ${problems} still ${problems === 1 ? "has" : "have"} problems.`);
    onClose();
  }

  // Exact dates across several months deserve a warning unless the filter pins one month.
  const oneMonth = selection.kind === "filter" && selection.filter.year != null && selection.filter.month != null;
  const warnMonths = mode === "exact" && exact !== "" && count > 1 && !oneMonth;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="w-[min(560px,calc(100vw-32px))]"
        onOpenAutoFocus={(e) => {
          if (!focusField) return;
          const el = document.getElementById(`import-edit-${focusField}`);
          if (el) {
            e.preventDefault();
            el.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{row ? `Edit ${row.sheet} row ${row.row_number}` : `Edit ${count} rows`}</DialogTitle>
          <DialogDescription>
            Fields you leave empty stay as they are. Nothing is saved to your entries until you start the import.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={(e) => void submit(e)}>
          {mixed && (
            <Alert role="note">
              <AlertDescription>
                The selection has both expenses and income rows, so only Date and Note can change. Select one sheet to
                change the other fields.
              </AlertDescription>
            </Alert>
          )}
          {!mixed && expenses && (
            <>
              <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
                <FormField label="Category">
                  {(c) => (
                    <Select value={category} onValueChange={setCategory}>
                      <SelectTrigger {...c} id="import-edit-category" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={KEEP}>{row?.category ? `Keep “${row.category}”` : "Keep current"}</SelectItem>
                        {(categories.data ?? []).map((cat) => (
                          <SelectItem key={cat.id} value={cat.name}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField label="Amount" description="Negative for a refund.">
                  {(c) => <MoneyInput {...c} value={amount} onValueChange={(t) => setAmount(t)} />}
                </FormField>
              </div>
              <FormField
                label="Merchant"
                description={
                  merchant.trim() ? "A name not stored yet is created when the import runs." : "Leave empty to keep each merchant."
                }
              >
                {(c) => (
                  <MerchantCombobox
                    id="import-edit-merchant"
                    label="Merchant"
                    value={merchant}
                    invalid={false}
                    describedBy={c["aria-describedby"]}
                    className="h-11 w-full rounded-md border border-solid border-input bg-card px-3 text-sm"
                    createLabel={(n) => `Use “${n}” as a new merchant`}
                    onChange={setMerchant}
                    onPick={(m) => setMerchant(m.name)}
                    onCommit={() => undefined}
                  />
                )}
              </FormField>
            </>
          )}
          {!mixed && !expenses && (
            <>
              <FormField label="Income source">
                {(c) => (
                  <Select value={source} onValueChange={setSource}>
                    <SelectTrigger {...c} id="import-edit-source" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={KEEP}>{row?.source ? `Keep “${row.source}”` : "Keep current"}</SelectItem>
                      {(sources.data ?? []).map((s) => (
                        <SelectItem key={s.id} value={s.name}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <div className="grid grid-cols-3 gap-4 max-sm:grid-cols-1">
                <FormField label="Gross">{(c) => <MoneyInput {...c} value={gross} onValueChange={(t) => setGross(t)} />}</FormField>
                <FormField label="Gross taxable">
                  {(c) => <MoneyInput {...c} value={taxable} onValueChange={(t) => setTaxable(t)} />}
                </FormField>
                <FormField label="Net">{(c) => <MoneyInput {...c} value={net} onValueChange={(t) => setNet(t)} />}</FormField>
              </div>
            </>
          )}

          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1.5 p-0 text-sm font-medium">Date</legend>
            <Segmented<DateMode>
              label="Date mode"
              value={mode}
              options={[
                { value: "exact", label: "Exact date" },
                { value: "day_of_month", label: "Day of month" },
              ]}
              onChange={setMode}
              className="self-start"
            />
            {mode === "exact" ? (
              <Input id="import-edit-date" type="date" aria-label="Exact date" value={exact} onChange={(e) => setExact(e.target.value)} />
            ) : (
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                aria-label="Day of month"
                placeholder="1 to 31"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            )}
            <p className="m-0 text-[13px] text-muted-foreground">{datePreview(mode, exact, day)}</p>
            {warnMonths && (
              <Alert role="note" className="border-unconfirmed-pill bg-unconfirmed-tint text-foreground">
                <TriangleAlert aria-hidden="true" className="text-unconfirmed-text" />
                <AlertDescription className="text-foreground">
                  The selected rows may be in different months. They will all move to this one date.
                </AlertDescription>
              </Alert>
            )}
          </fieldset>

          <FormField label="Note" description="Leave empty to keep each note.">
            {(c) => (
              <Input {...c} value={note} maxLength={500} disabled={clearNote} onChange={(e) => setNote(e.target.value)} />
            )}
          </FormField>
          <div className="flex items-center gap-2">
            <Checkbox id="import-edit-clear-note" checked={clearNote} onCheckedChange={(v) => setClearNote(v === true)} />
            <Label htmlFor="import-edit-clear-note">Clear the note</Label>
          </div>

          <p className="m-0 text-sm text-muted-foreground" data-testid="edit-summary">
            Will update {count} {count === 1 ? "row" : "rows"}. Rows are checked again after the change; any that still have
            problems are listed afterwards.
          </p>
          {error && <ErrorLine>{error}</ErrorLine>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={edit.isPending}>
              Apply
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
