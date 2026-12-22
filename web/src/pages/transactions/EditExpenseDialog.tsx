import { useId, useState } from "react";
import { errorMessage, useCategories, useEntryMutations, useLabelMutations, type Schemas } from "../../api";
import { LabelBadges, LabelPicker } from "../../components/LabelControls";
import { MerchantCombobox } from "../../components/MerchantCombobox";
import { formatShortDate, isDate } from "../../lib/dates";
import { MERCHANT_MAX, NOTE_MAX } from "../../lib/limits";
import { centsToInput, parseCents } from "../../lib/money";
import { MoneyInput } from "../../components/MoneyInput";
import { Input, inputVariants } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { EditDialog, FieldGrid, FormField, Optional } from "./EditDialog";
import { invalidProps, serverErrors } from "./form";

type Field = "date" | "merchant" | "category" | "amount" | "note";
type Errors = Partial<Record<Field, string>>;

const SERVER_FIELDS: Record<string, Field> = {
  date: "date",
  merchant_name: "merchant",
  category_id: "category",
  amount_cents: "amount",
  note: "note",
  refunded_expense_id: "amount",
};

const ORDER: Field[] = ["date", "merchant", "category", "amount", "note"];

/** What the editor needs to know about an expense, so search results can open it too. */
export type EditableExpense = Pick<
  Schemas["Expense"],
  "id" | "date" | "merchant" | "category_id" | "amount_cents" | "note" | "refunded_expense_id"
> & {
  /** Absent from a search result, which then offers no labels here (bulk edit does). */
  label_ids?: string[];
};

/**
 * Edits one expense or refund. Only changed fields are sent (PATCH); saving an unconfirmed template
 * copy also confirms it (api/openapi.yaml). A negative amount is a refund.
 * @param props - The entry, and `onClose`, called after saving too.
 * @returns The open dialog.
 */
export function EditExpenseDialog({ expense, onClose }: { expense: EditableExpense; onClose: () => void }) {
  const uid = useId();
  const categories = useCategories();
  const { updateExpense } = useEntryMutations();
  const [date, setDate] = useState(expense.date);
  const [merchant, setMerchant] = useState(expense.merchant.name);
  const [categoryId, setCategoryId] = useState(expense.category_id);
  const [amount, setAmount] = useState(centsToInput(expense.amount_cents));
  const [note, setNote] = useState(expense.note ?? "");
  const [labelIds, setLabelIds] = useState(expense.label_ids ?? []);
  const { set: setLabels } = useLabelMutations();
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string | null>(null);
  /**
   * An id that is unique to this dialog.
   * @param f - The field.
   * @returns The id.
   */
  const id = (f: Field) => `${uid}-${f}`;

  /**
   * Makes a field's change handler, which also clears its error.
   * @param f - The field.
   * @param set - Stores the new text.
   * @returns The handler.
   */
  function edit(f: Field, set: (v: string) => void) {
    return (v: string) => {
      set(v);
      if (errors[f])
        setErrors((prev) => {
          const next = { ...prev };
          delete next[f];
          return next;
        });
    };
  }

  /**
   * Checks every field.
   * @returns The errors by field; empty when the entry can be saved.
   */
  function validate(): Errors {
    const e: Errors = {};
    if (!isDate(date)) e.date = "Pick a date.";
    if (!merchant.trim()) e.merchant = "Enter a merchant.";
    else if (merchant.trim().length > MERCHANT_MAX) e.merchant = `Keep it under ${MERCHANT_MAX} characters.`;
    if (!categoryId) e.category = "Choose a category.";
    const cents = parseCents(amount);
    if (!amount.trim()) e.amount = "Enter an amount.";
    else if (cents === null) e.amount = "Enter an amount like 12.34, or −12.34 for a refund.";
    else if (cents === 0) e.amount = "The amount can’t be zero.";
    if (note.trim().length > NOTE_MAX) e.note = `Keep the note under ${NOTE_MAX} characters.`;
    return e;
  }

  /**
   * Only what changed. Turning a refund back into an expense also drops its link.
   * @returns The request body; empty when nothing changed.
   */
  function changes(): Schemas["ExpenseUpdate"] {
    const body: Schemas["ExpenseUpdate"] = {};
    const cents = parseCents(amount)!;
    const nextNote = note.trim() || null;
    if (date !== expense.date) body.date = date;
    if (merchant.trim() !== expense.merchant.name) body.merchant_name = merchant.trim();
    if (categoryId !== expense.category_id) body.category_id = categoryId;
    if (cents !== expense.amount_cents) body.amount_cents = cents;
    if (nextNote !== expense.note) body.note = nextNote;
    if (cents > 0 && expense.refunded_expense_id) body.refunded_expense_id = null;
    return body;
  }

  /**
   * Checks and saves the changes, then closes. With no changes it just closes. After a failure it
   * stays open, with the errors on the fields.
   */
  async function save() {
    if (updateExpense.isPending || setLabels.isPending) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setAlert("Check the highlighted fields. Nothing was saved.");
      focusFirst(e);
      return;
    }
    setAlert(null);
    const body = changes();
    const relabelled =
      parseCents(amount)! > 0 && [...labelIds].sort().join() !== [...(expense.label_ids ?? [])].sort().join();
    if (Object.keys(body).length === 0 && !relabelled) {
      onClose();
      return;
    }
    try {
      // Labels go on their own route, so labelling alone doesn't confirm a template copy.
      if (Object.keys(body).length > 0) await updateExpense.mutateAsync({ id: expense.id, body });
      if (relabelled) await setLabels.mutateAsync({ id: expense.id, label_ids: labelIds });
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

  const kind = expense.amount_cents < 0 ? "refund" : "expense";
  return (
    <EditDialog
      open
      title={`Edit ${kind}`}
      description={`${expense.merchant.name} · ${formatShortDate(expense.date)}. Use a negative amount for a refund.`}
      pending={updateExpense.isPending || setLabels.isPending}
      alert={alert}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <FieldGrid>
        <FormField id={id("date")} label="Date" error={errors.date}>
          <Input
            id={id("date")}
            type="date"
            required
            value={date}
            onChange={(e) => edit("date", setDate)(e.target.value)}
            {...invalidProps(id("date"), errors.date)}
          />
        </FormField>
        <FormField id={id("amount")} label="Amount" error={errors.amount}>
          <MoneyInput
            id={id("amount")}
            value={amount}
            onValueChange={(text) => edit("amount", setAmount)(text)}
            {...invalidProps(id("amount"), errors.amount)}
          />
        </FormField>
        <FormField id={id("merchant")} label="Merchant" error={errors.merchant} wide>
          <MerchantCombobox
            id={id("merchant")}
            label="Merchant"
            className={inputVariants()}
            value={merchant}
            invalid={!!errors.merchant}
            describedBy={errors.merchant ? `${id("merchant")}-err` : undefined}
            onChange={edit("merchant", setMerchant)}
            onPick={(m) => edit("merchant", setMerchant)(m.name)}
            onCommit={() => {}}
          />
        </FormField>
        <FormField id={id("category")} label="Category" error={errors.category} wide>
          <Select value={categoryId} onValueChange={edit("category", setCategoryId)}>
            <SelectTrigger id={id("category")} className="w-full" {...invalidProps(id("category"), errors.category)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(categories.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id={id("note")}
          label={
            <>
              Note <Optional />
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
            onChange={(e) => edit("note", setNote)(e.target.value)}
            {...invalidProps(id("note"), errors.note)}
          />
        </FormField>
      </FieldGrid>
      {expense.label_ids && !amount.trim().startsWith("-") && !amount.trim().startsWith("−") && (
        <div className="flex flex-wrap items-center gap-2">
          <LabelPicker name="Labels" text="Labels" value={labelIds} onChange={setLabelIds} />
          <LabelBadges ids={labelIds} />
        </div>
      )}
    </EditDialog>
  );
}
