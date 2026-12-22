import { TriangleAlert } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FormField } from "@/components/FormField";
import { LabelBadges, LabelPicker } from "@/components/LabelControls";
import { MerchantCombobox } from "@/components/MerchantCombobox";
import { MoneyInput } from "@/components/MoneyInput";
import { Segmented } from "@/components/Segmented";
import {
  errorMessage,
  exactMerchant,
  useBulkEditActions,
  useCategories,
  useIncomeSources,
  useLabels,
  useMerchantSearch,
  useSimilarMerchants,
  type BulkEditChanges,
  type BulkEditResult,
} from "../../api";
import { formatShortDate } from "../../lib/dates";
import { formatCents, parseCents } from "../../lib/money";
import { ErrorLine } from "../import/parts";
import { dateChange, datePreview, type DateMode } from "../import/review/helpers";
import { isMixed, selectionCount, selectionKinds, toTarget, type Selection } from "./selection";

const KEEP = "__keep__";

/**
 * The dialog on desktop, a bottom sheet on a phone (#295).
 * @param props - The title and line under it, the body, the footer's buttons, `onClose` and where the
 *   opening focus goes.
 * @returns The open dialog or sheet.
 */
function Frame({
  mobile,
  title,
  description,
  onClose,
  onOpenAutoFocus,
  children,
  footer,
}: {
  mobile: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onOpenAutoFocus?: (e: Event) => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  if (mobile) {
    return (
      <Sheet open onOpenChange={(o) => !o && onClose()}>
        <SheetContent onOpenAutoFocus={onOpenAutoFocus} side="bottom" className="max-h-[90vh] overflow-auto">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4">{children}</div>
          <SheetFooter>{footer}</SheetFooter>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent onOpenAutoFocus={onOpenAutoFocus} className="w-[min(600px,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">{children}</div>
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Values = NonNullable<BulkEditResult["items"][number]["before"]>;

/**
 * Edits many entries (#295); one entry uses the month view's editors. Fields left empty stay as they
 * are. A mixed selection can only change Date and Note. "Preview changes" runs the dry run and
 * shows before and after; Apply writes one undoable batch.
 * @param props - The selection, how to show it, and what to do on closing and after the edit is
 *   applied.
 * @returns The form, or the preview once it has loaded.
 */
export function BulkEditDialog({
  selection,
  spansMonths,
  mobile,
  focus,
  onClose,
  onApplied,
}: {
  selection: Selection;
  /** The field the opening action names; it takes focus. */
  focus?: "merchant" | "category" | "date" | "note";
  /** The selected entries may fall in different months: Date starts as Day of month. */
  spansMonths: boolean;
  mobile: boolean;
  onClose: () => void;
  onApplied: (result: BulkEditResult) => void;
}) {
  const { preview, apply } = useBulkEditActions();
  /**
   * Gives the field the opening action names the dialog's opening focus. Not on a timer: a later
   * move would take focus from whatever is being typed by then.
   * @param e - The dialog's opening focus event; its target is the dialog.
   */
  function focusField(e: Event) {
    if (!focus) return;
    const field = {
      merchant: "#search-edit-merchant",
      category: "button[role=combobox]",
      date: "[aria-label='Exact date'],[aria-label='Day of month']",
      note: "input[maxlength='500']",
    }[focus];
    const el = (e.target as HTMLElement).querySelector<HTMLElement>(field);
    if (!el) return;
    e.preventDefault();
    el.focus();
  }
  const categories = useCategories();
  const sources = useIncomeSources();
  const labels = useLabels();
  const mixed = isMixed(selection);
  const expenses = selectionKinds(selection).includes("expense");
  const count = selectionCount(selection);

  const [category, setCategory] = useState(KEEP);
  const [source, setSource] = useState(KEEP);
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [gross, setGross] = useState("");
  const [taxable, setTaxable] = useState("");
  const [net, setNet] = useState("");
  const [note, setNote] = useState("");
  const [clearNote, setClearNote] = useState(false);
  const [mode, setMode] = useState<DateMode>(spansMonths ? "day_of_month" : "exact");
  const [exact, setExact] = useState("");
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkEditResult | null>(null);
  const [addLabels, setAddLabels] = useState<string[]>([]);
  const [removeLabels, setRemoveLabels] = useState<string[]>([]);

  /**
   * How an entry reads in the preview: every field an edit can change.
   * @param v - The entry's values, before or after the edit.
   * @param type - The entry's kind, which decides the fields shown.
   * @returns The values joined with " · "; missing ones are left out.
   */
  function describe(v: Values, type: "expense" | "income") {
    const parts: (string | undefined)[] = [formatShortDate(v.date)];
    if (type === "expense") {
      parts.push(v.merchant, (categories.data ?? []).find((c) => c.id === v.category_id)?.name);
      if (v.amount_cents != null) parts.push(formatCents(v.amount_cents));
      parts.push(...(labels.data ?? []).filter((l) => v.label_ids?.includes(l.id)).map((l) => l.name));
    } else {
      parts.push((sources.data ?? []).find((s) => s.id === v.income_source_id)?.name);
      if (v.gross_cents != null) parts.push(`Gross ${formatCents(v.gross_cents)}`);
      if (v.gross_taxable_cents != null) parts.push(`Taxable ${formatCents(v.gross_taxable_cents)}`);
      if (v.net_cents != null) parts.push(`Net ${formatCents(v.net_cents)}`);
    }
    parts.push(v.note ?? undefined);
    return parts.filter(Boolean).join(" · ");
  }

  // "Creates a new merchant", and the closest stored name as a suggestion.
  const typed = merchant.trim();
  const search = useMerchantSearch(typed);
  const known = search.data ?? [];
  const exactHit = exactMerchant(known, typed);
  const createsMerchant = expenses && !mixed && typed !== "" && search.isSuccess && !exactHit;
  // The import review's near matches (a typo or other punctuation), then names containing the text.
  const near = useSimilarMerchants(createsMerchant ? typed : "");
  const similar = createsMerchant ? (near.data?.similar[0] ?? known[0]?.name) : undefined;

  /**
   * Reads a money field.
   * @param text - The typed text.
   * @returns Integer cents, undefined when it is empty, or NaN when it isn't an amount.
   */
  const money = (text: string) => (text.trim() ? (parseCents(text) ?? NaN) : undefined);

  /**
   * Collects the filled-in fields. Fields that don't apply to the selection's kind are ignored.
   * @returns The changes, or what is wrong with the form.
   */
  function build(): { changes?: BulkEditChanges; error?: string } {
    const changes: BulkEditChanges = {};
    const d = dateChange(mode, exact, day);
    if (d.error) return { error: d.error };
    if (d.change) changes.date = d.change;
    if (clearNote) changes.note = "";
    else if (note !== "") changes.note = note;
    if (!mixed) {
      if (expenses) {
        if (category !== KEEP) changes.category_id = category;
        if (typed) changes.merchant = typed;
        const a = money(amount);
        if (a !== undefined) changes.amount_cents = a;
        if (addLabels.length) changes.add_label_ids = addLabels;
        if (removeLabels.length) changes.remove_label_ids = removeLabels;
      } else {
        if (source !== KEEP) changes.source_id = source;
        const g = money(gross);
        const t = money(taxable);
        const n = money(net);
        if (g !== undefined) changes.gross_cents = g;
        if (t !== undefined) changes.gross_taxable_cents = t;
        if (n !== undefined) changes.net_cents = n;
      }
    }
    if (Object.values(changes).some((v) => typeof v === "number" && (Number.isNaN(v) || v < 0))) {
      return { error: "Enter amounts as positive numbers, for example 12.50." };
    }
    if (changes.amount_cents === 0) return { error: "An amount must be more than zero." };
    if (Object.keys(changes).length === 0) return { error: "Fill in at least one field to change." };
    return { changes };
  }

  const [changes, setChanges] = useState<BulkEditChanges | null>(null);

  /**
   * Runs the dry run and shows its result. Nothing is saved.
   * @param e - The form's submit event, when it came from Enter.
   */
  async function onPreview(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    const built = build();
    if (built.error || !built.changes) return setError(built.error ?? null);
    try {
      setResult(await preview.mutateAsync({ target: toTarget(selection), changes: built.changes }));
      setChanges(built.changes);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  /**
   * Applies the changes that were previewed as one batch, then closes. A failure shows under the
   * preview.
   */
  async function onApply() {
    if (!changes) return;
    setError(null);
    try {
      onApplied(await apply.mutateAsync({ target: toTarget(selection), changes }));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const warnMonths = mode === "exact" && exact !== "" && count > 1 && spansMonths;
  const title = `Edit ${count} ${count === 1 ? "entry" : "entries"}`;

  if (result) {
    const blocked = result.problems.length > 0;
    return (
      <Frame
        mobile={mobile}
        title="Preview changes"
        description="Nothing is saved until you apply."
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setResult(null)}>
              Back
            </Button>
            <Button type="button" disabled={blocked || result.changed === 0 || apply.isPending} onClick={() => void onApply()}>
              Apply to {result.changed} {result.changed === 1 ? "entry" : "entries"}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm" data-testid="preview-summary">
          {result.matched} matched · {result.changed} will change · {result.unchanged} already match
        </p>
        {result.created_merchants.length > 0 && (
          <Alert role="note">
            <AlertDescription>
              Creates {result.created_merchants.length === 1 ? "a new merchant" : "new merchants"}:{" "}
              {result.created_merchants.map((m) => (
                <Badge key={m} variant="selected" className="mr-1">
                  {m}
                </Badge>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {blocked && (
          <Alert variant="destructive">
            <AlertDescription>
              <p className="m-0 font-semibold">
                {result.problems.length} {result.problems.length === 1 ? "entry fails" : "entries fail"} the checks. Go back and
                change the edit.
              </p>
              <ul className="m-0 mt-1 list-disc pl-5">
                {result.problems.slice(0, 5).map((p) => (
                  <li key={`${p.type}:${p.id}:${p.column}`}>{p.message}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        <ol aria-label="Changed entries" className="m-0 flex max-h-[280px] list-none flex-col gap-2 overflow-auto p-0">
          {result.items.map((it) => (
            <li key={`${it.type}:${it.id}`} className="rounded-md border border-solid border-border p-2 text-sm">
              <span className="block text-muted-foreground line-through">{describe(it.before, it.type)}</span>
              <span className="block font-medium">{describe(it.after, it.type)}</span>
            </li>
          ))}
        </ol>
        {result.changed > result.items.length && (
          <p className="m-0 text-xs text-muted-foreground">Showing the first {result.items.length} changes.</p>
        )}
        {error && <ErrorLine>{error}</ErrorLine>}
      </Frame>
    );
  }

  return (
    <Frame
      mobile={mobile}
      onOpenAutoFocus={focusField}
      title={title}
      description="Fields you leave empty stay as they are. You can undo the edit afterwards."
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={preview.isPending} onClick={() => void onPreview()}>
            Preview changes
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" noValidate onSubmit={(e) => void onPreview(e)}>
        {mixed && (
          <Alert role="note">
            <AlertDescription>
              The selection has both expenses and income, so only Date and Note can change. Select one kind to change the
              other fields.
            </AlertDescription>
          </Alert>
        )}
        {!mixed && expenses && (
          <>
            <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              <FormField label="Category">
                {(c) => (
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={KEEP}>Keep current</SelectItem>
                      {(categories.data ?? []).map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField label="Amount" description="The size of the amount; refunds stay negative.">
                {(c) => <MoneyInput {...c} value={amount} onValueChange={(t) => setAmount(t)} />}
              </FormField>
            </div>
            <FormField
              label="Merchant"
              description={typed ? undefined : "Leave empty to keep each merchant."}
            >
              {(c) => (
                <MerchantCombobox
                  id="search-edit-merchant"
                  label="Merchant"
                  value={merchant}
                  invalid={false}
                  describedBy={c["aria-describedby"]}
                  className="h-11 w-full rounded-md border border-solid border-input bg-card px-3 text-sm"
                  onChange={setMerchant}
                  onPick={(m) => setMerchant(m.name)}
                  onCommit={() => undefined}
                />
              )}
            </FormField>
            {createsMerchant && (
              <p className="m-0 flex flex-wrap items-center gap-2 text-sm" data-testid="new-merchant">
                <Badge variant="selected">Creates a new merchant</Badge>
                {similar && (
                  <span>
                    Did you mean{" "}
                    <Button type="button" variant="link" className="h-auto p-0" onClick={() => setMerchant(similar)}>
                      {similar}
                    </Button>
                    ?
                  </span>
                )}
              </p>
            )}
          </>
        )}
        {!mixed && expenses && (
          <div className="flex flex-col gap-2">
            {(
              [
                ["Add labels", addLabels, setAddLabels],
                ["Remove labels", removeLabels, setRemoveLabels],
              ] as const
            ).map(([text, value, set]) => (
              <div key={text} className="flex flex-wrap items-center gap-2">
                <LabelPicker name={text} text={text} value={value} onChange={set} />
                <LabelBadges ids={value} />
              </div>
            ))}
            <p className="m-0 text-[13px] text-muted-foreground">Refunds are left as they are: they follow their expense.</p>
          </div>
        )}
        {!mixed && !expenses && (
          <>
            <FormField label="Income source">
              {(c) => (
                <Select value={source} onValueChange={setSource}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={KEEP}>Keep current</SelectItem>
                    {(sources.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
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
            <Input type="date" aria-label="Exact date" value={exact} onChange={(e) => setExact(e.target.value)} />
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
          <p className="m-0 text-[13px] text-muted-foreground">{datePreview(mode, exact, day).replace(/rows?/g, "entries")}</p>
          {warnMonths && (
            <Alert role="note" className="border-unconfirmed-pill bg-unconfirmed-tint text-foreground">
              <TriangleAlert aria-hidden="true" className="text-unconfirmed-text" />
              <AlertDescription className="text-foreground">
                The selected entries may be in different months. They will all move to this one date.
              </AlertDescription>
            </Alert>
          )}
        </fieldset>

        <FormField label="Note" description="Leave empty to keep each note.">
          {(c) => <Input {...c} value={note} maxLength={500} disabled={clearNote} onChange={(e) => setNote(e.target.value)} />}
        </FormField>
        <div className="flex items-center gap-2">
          <Checkbox id="search-edit-clear-note" checked={clearNote} onCheckedChange={(v) => setClearNote(v === true)} />
          <Label htmlFor="search-edit-clear-note">Clear the note</Label>
        </div>
        <p className="m-0 text-sm text-muted-foreground">
          Will update {count} {count === 1 ? "entry" : "entries"}. Edited entries become confirmed.
        </p>
        {error && <ErrorLine>{error}</ErrorLine>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Frame>
  );
}
