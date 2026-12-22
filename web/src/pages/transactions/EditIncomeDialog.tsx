import { useId, useState } from "react";
import { errorMessage, useEntryMutations, useIncomeSources, type Schemas } from "../../api";
import { formatShortDate, isDate } from "../../lib/dates";
import { NOTE_MAX } from "../../lib/limits";
import { centsToInput, parseCents } from "../../lib/money";
import { formatTaxRate } from "../../lib/taxRate";
import { MoneyInput } from "../../components/MoneyInput";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { EditDialog, FieldGrid, FormField, Optional } from "./EditDialog";
import { invalidProps, serverErrors } from "./form";

type MoneyField = "gross" | "taxable" | "net";
type Field = MoneyField | "source" | "date" | "note";
type Errors = Partial<Record<Field, string>>;

const SERVER_FIELDS: Record<string, Field> = {
  income_source_id: "source",
  date: "date",
  gross_cents: "gross",
  gross_taxable_cents: "taxable",
  net_cents: "net",
  note: "note",
};

const ORDER: Field[] = ["source", "date", "note", "gross", "taxable", "net"];
const LABELS: Record<MoneyField, string> = { gross: "gross", taxable: "gross taxable", net: "net" };

/** What the editor needs to know about an income entry, so search results can open it too. */
export type EditableIncome = Pick<
  Schemas["IncomeEntry"],
  "id" | "income_source_id" | "date" | "note" | "gross_cents" | "gross_taxable_cents" | "net_cents"
>;

/**
 * Edits one income entry. Only changed fields are sent (PATCH); saving an unconfirmed template copy
 * also confirms it. Taxable and net can't exceed gross.
 * @param props - The entry, and `onClose`, called after saving too.
 * @returns The open dialog.
 */
export function EditIncomeDialog({ entry, onClose }: { entry: EditableIncome; onClose: () => void }) {
  const uid = useId();
  const sources = useIncomeSources();
  const { updateIncome } = useEntryMutations();
  const [sourceId, setSourceId] = useState(entry.income_source_id);
  const [date, setDate] = useState(entry.date);
  const [note, setNote] = useState(entry.note ?? "");
  const [money, setMoney] = useState<Record<MoneyField, string>>({
    gross: centsToInput(entry.gross_cents),
    taxable: centsToInput(entry.gross_taxable_cents),
    net: centsToInput(entry.net_cents),
  });
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string | null>(null);
  /**
   * An id that is unique to this dialog.
   * @param f - The field.
   * @returns The id.
   */
  const id = (f: Field) => `${uid}-${f}`;
  const cents = { gross: parseCents(money.gross), taxable: parseCents(money.taxable), net: parseCents(money.net) };

  /**
   * Drops the given fields' errors.
   * @param fs - The fields that changed.
   */
  function clear(...fs: Field[]) {
    if (fs.some((f) => errors[f])) {
      setErrors((prev) => {
        const next = { ...prev };
        for (const f of fs) delete next[f];
        return next;
      });
    }
  }

  /**
   * Checks every field.
   * @returns The errors by field; empty when the entry can be saved.
   */
  function validate(): Errors {
    const e: Errors = {};
    if (!sourceId) e.source = "Choose a source.";
    if (!isDate(date)) e.date = "Pick a date.";
    for (const f of ["gross", "taxable", "net"] as MoneyField[]) {
      const c = cents[f];
      if (!money[f].trim()) e[f] = `Enter the ${LABELS[f]} amount (0 if none).`;
      else if (c === null) e[f] = "Enter an amount like 1234.56.";
      else if (c < 0) e[f] = "Income amounts can’t be negative.";
    }
    if (!e.gross && !e.taxable && cents.taxable! > cents.gross!) e.taxable = "Gross taxable can’t be more than gross.";
    if (!e.gross && !e.net && cents.net! > cents.gross!) e.net = "Net can’t be more than gross.";
    if (note.trim().length > NOTE_MAX) e.note = `Keep the label under ${NOTE_MAX} characters.`;
    return e;
  }

  /**
   * Only what changed.
   * @returns The request body; empty when nothing changed.
   */
  function changes(): Schemas["IncomeEntryUpdate"] {
    const body: Schemas["IncomeEntryUpdate"] = {};
    const nextNote = note.trim() || null;
    if (sourceId !== entry.income_source_id) body.income_source_id = sourceId;
    if (date !== entry.date) body.date = date;
    if (nextNote !== entry.note) body.note = nextNote;
    if (cents.gross !== entry.gross_cents) body.gross_cents = cents.gross!;
    if (cents.taxable !== entry.gross_taxable_cents) body.gross_taxable_cents = cents.taxable!;
    if (cents.net !== entry.net_cents) body.net_cents = cents.net!;
    return body;
  }

  /**
   * Checks and saves the changes, then closes. With no changes it just closes. After a failure it
   * stays open, with the errors on the fields.
   */
  async function save() {
    if (updateIncome.isPending) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setAlert("Check the highlighted fields. Nothing was saved.");
      focusFirst(e);
      return;
    }
    setAlert(null);
    const body = changes();
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    try {
      await updateIncome.mutateAsync({ id: entry.id, body });
      onClose();
    } catch (err) {
      const { byField, other } = serverErrors(err, SERVER_FIELDS);
      setErrors(byField);
      setAlert([`Nothing was saved. ${errorMessage(err)}`, ...other].join(" "));
      focusFirst(byField);
    }
  }

  /**
   * Focuses the first field with an error.
   * @param e - The errors by field.
   */
  function focusFirst(e: Errors) {
    const f = ORDER.find((k) => e[k]);
    if (f) document.getElementById(id(f))?.focus();
  }

  const sourceName = sources.data?.find((s) => s.id === entry.income_source_id)?.name ?? "Income";
  const rate = cents.taxable !== null && cents.net !== null && cents.taxable >= 0 ? formatTaxRate(cents.taxable, cents.net) : "—";

  /**
   * One of the three money fields. Changing gross also clears the errors that compare with it.
   * @param f - Which amount it is.
   * @param label - The field's label.
   * @returns The labelled field.
   */
  const moneyInput = (f: MoneyField, label: string) => (
    <FormField id={id(f)} label={label} error={errors[f]}>
      <MoneyInput
        id={id(f)}
        value={money[f]}
        onValueChange={(text) => {
          setMoney((m) => ({ ...m, [f]: text }));
          clear(f, ...(f === "gross" ? (["taxable", "net"] as Field[]) : []));
        }}
        {...invalidProps(id(f), errors[f])}
      />
    </FormField>
  );

  return (
    <EditDialog
      open
      title="Edit income entry"
      description={`${sourceName} · ${formatShortDate(entry.date)}.`}
      pending={updateIncome.isPending}
      alert={alert}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <FieldGrid>
        <FormField id={id("source")} label="Source" error={errors.source}>
          <Select
            value={sourceId}
            onValueChange={(v) => {
              setSourceId(v);
              clear("source");
            }}
          >
            <SelectTrigger id={id("source")} className="w-full" {...invalidProps(id("source"), errors.source)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(sources.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField id={id("date")} label="Date" error={errors.date}>
          <Input
            id={id("date")}
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              clear("date");
            }}
            {...invalidProps(id("date"), errors.date)}
          />
        </FormField>
        <FormField
          id={id("note")}
          label={
            <>
              Label <Optional />
            </>
          }
          error={errors.note}
          wide
        >
          <Input
            id={id("note")}
            type="text"
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              clear("note");
            }}
            {...invalidProps(id("note"), errors.note)}
          />
        </FormField>
        {moneyInput("gross", "Gross")}
        {moneyInput("taxable", "Gross taxable")}
        {moneyInput("net", "Net")}
        <div className="flex flex-col justify-end gap-1.5 rounded-md bg-muted px-3 py-2">
          <span className="text-[13px] font-medium text-muted-foreground">Tax rate</span>
          <strong aria-live="polite" className="text-base font-bold tabular-nums">{rate}</strong>
        </div>
      </FieldGrid>
    </EditDialog>
  );
}
