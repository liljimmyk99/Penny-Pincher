import { useRef, useState } from "react";
import { errorMessage, fieldErrors, useEntryMutations, useIncomeSources, type Schemas } from "../../../api";
import { FormField } from "../../../components/FormField";
import { MoneyInput } from "../../../components/MoneyInput";
import { Input } from "../../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";
import { defaultDateFor, isDate } from "../../../lib/dates";
import { formatCents, parseCents } from "../../../lib/money";
import { NOTE_MAX } from "../expenseRows";
import { EntryFooter, focusInvalid } from "./EntryFooter";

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
const LABELS: Record<MoneyField, string> = { gross: "Gross", taxable: "Gross taxable", net: "Net" };
const BLANK = { gross: "", taxable: "", net: "" };

/** One paycheck or one-off job; same rules as the Add entries page's income card. */
export function IncomeEntryForm({ month, onClose }: { month: string; onClose: () => void }) {
  const sources = useIncomeSources();
  const { createIncome } = useEntryMutations();
  const [sourceId, setSourceId] = useState("");
  const [date, setDate] = useState(() => defaultDateFor(month));
  const [note, setNote] = useState("");
  const [money, setMoney] = useState<Record<MoneyField, string>>(BLANK);
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const grossRef = useRef<HTMLInputElement>(null);

  const list = sources.data ?? [];
  const selected = list.find((s) => s.id === sourceId) ?? list[0];
  const clear = (...fs: Field[]) => {
    setSaved(null);
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !fs.includes(k as Field))));
  };

  function validate(c: Record<MoneyField, number | null>): Errors {
    const e: Errors = {};
    if (!selected) e.source = "Choose a source.";
    if (!isDate(date)) e.date = "Pick a date.";
    for (const f of ["gross", "taxable", "net"] as MoneyField[]) {
      if (!money[f].trim()) e[f] = `Enter the ${LABELS[f].toLowerCase()} amount (0 if none).`;
      else if (c[f] === null) e[f] = "Enter an amount like 1234.56.";
      else if (c[f]! < 0) e[f] = "Income amounts can’t be negative.";
    }
    if (!e.gross && !e.taxable && c.taxable! > c.gross!) e.taxable = "Gross taxable can’t be more than gross.";
    if (!e.gross && !e.net && c.net! > c.gross!) e.net = "Net can’t be more than gross.";
    if (note.trim().length > NOTE_MAX) e.note = `Keep the label under ${NOTE_MAX} characters.`;
    return e;
  }

  async function save(another: boolean) {
    if (createIncome.isPending) return;
    const c = { gross: parseCents(money.gross), taxable: parseCents(money.taxable), net: parseCents(money.net) };
    const found = validate(c);
    setErrors(found);
    if (Object.keys(found).length) {
      setAlert("Check the highlighted fields. Nothing was saved.");
      focusInvalid(formRef.current);
      return;
    }
    setAlert(null);
    const body: Schemas["IncomeEntryCreate"] = {
      income_source_id: selected!.id,
      date,
      gross_cents: c.gross!,
      gross_taxable_cents: c.taxable!,
      net_cents: c.net!,
      note: note.trim() || null,
      confirmed: true,
    };
    try {
      await createIncome.mutateAsync(body);
    } catch (err) {
      const server: Errors = {};
      const other: string[] = [];
      for (const [field, issue] of Object.entries(fieldErrors(err))) {
        const f = SERVER_FIELDS[field];
        if (f) server[f] ??= issue;
        else other.push(issue);
      }
      setErrors(server);
      setAlert([`Nothing was saved. ${errorMessage(err)}`, ...other].join(" "));
      return;
    }
    if (!another) return onClose();
    setSaved(`Saved ${formatCents(body.net_cents)} net from ${selected!.name}.`);
    setMoney(BLANK);
    setNote("");
    grossRef.current?.focus();
  }

  const money3 = (f: MoneyField) => (
    <FormField label={LABELS[f]} error={errors[f]}>
      {(props) => (
        <MoneyInput
          {...props}
          ref={f === "gross" ? grossRef : undefined}
          value={money[f]}
          onValueChange={(text) => {
            setMoney((m) => ({ ...m, [f]: text }));
            clear(f);
          }}
        />
      )}
    </FormField>
  );

  return (
    <form
      ref={formRef}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <FormField label="Source" error={errors.source}>
          {(props) => (
            <Select value={selected?.id ?? ""} onValueChange={(v) => { setSourceId(v); clear("source"); }}>
              <SelectTrigger {...props} className="w-full">
                <SelectValue placeholder={sources.isPending ? "Loading…" : "Choose a source"} />
              </SelectTrigger>
              <SelectContent>
                {list.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField label="Date" error={errors.date}>
          {(props) => (
            <Input {...props} type="date" required value={date} onChange={(e) => { setDate(e.target.value); clear("date"); }} />
          )}
        </FormField>
        {money3("gross")}
        {money3("taxable")}
        {money3("net")}
        <FormField label={<>Label <span className="font-normal text-muted-foreground">optional</span></>} error={errors.note}>
          {(props) => (
            <Input {...props} type="text" maxLength={NOTE_MAX} value={note} onChange={(e) => { setNote(e.target.value); clear("note"); }} />
          )}
        </FormField>
      </div>
      <EntryFooter alert={alert} saved={saved} pending={createIncome.isPending} onCancel={onClose} onSaveAnother={() => void save(true)} />
    </form>
  );
}
