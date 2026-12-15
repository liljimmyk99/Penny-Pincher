import { useId, useRef, useState } from "react";
import { errorMessage, useCategories, useEntryMutations } from "../../../api";
import { FormField } from "../../../components/FormField";
import { MerchantCombobox } from "../../../components/MerchantCombobox";
import { MoneyInput } from "../../../components/MoneyInput";
import { Input, inputVariants } from "../../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";
import { Switch } from "../../../components/ui/switch";
import { defaultDateFor } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import { batchErrors, emptyRow, NOTE_MAX, rowCents, toCreate, validateRow, type ExpenseRow, type RowErrors } from "../expenseRows";
import { RefundLink } from "../RefundLink";
import { EntryFooter, focusInvalid } from "./EntryFooter";

/** One expense or refund (web/AGENTS.md "Add entry dialog", #338). Amount first. */
export function ExpenseEntryForm({ month, onClose }: { month: string; onClose: () => void }) {
  const uid = useId();
  const categories = useCategories();
  const { createExpenses } = useEntryMutations();
  const [row, setRow] = useState<ExpenseRow>(() => emptyRow(defaultDateFor(month)));
  const [errors, setErrors] = useState<RowErrors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const cats = categories.data ?? [];
  // The first category stands in until one is chosen.
  const current: ExpenseRow = { ...row, categoryId: row.categoryId || cats[0]?.id || "" };
  const id = (f: string) => `${uid}-${f}`;
  const change = (patch: Partial<ExpenseRow>, field?: keyof RowErrors) => {
    setRow((r) => ({ ...r, ...patch }));
    setSaved(null);
    if (field && errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  async function save(another: boolean) {
    if (createExpenses.isPending) return;
    const found = validateRow(current);
    setErrors(found);
    if (Object.keys(found).length) {
      setAlert("Check the highlighted fields. Nothing was saved.");
      focusInvalid(formRef.current);
      return;
    }
    setAlert(null);
    try {
      await createExpenses.mutateAsync([toCreate(current)]);
    } catch (err) {
      const { byRow, other } = batchErrors(err, [current]);
      setErrors(byRow.get(current.key) ?? {});
      setAlert([`Nothing was saved. ${errorMessage(err)}`, ...other].join(" "));
      return;
    }
    if (!another) return onClose();
    setSaved(`Saved ${current.merchant.trim()} · ${formatCents(rowCents(current)!)}.`);
    // Keep date, category and the refund switch; clear amount, merchant and note.
    setRow({ ...current, merchant: "", merchantId: null, amount: "", note: "", refundedExpenseId: null });
    amountRef.current?.focus();
  }

  const name = (catId: string) => cats.find((c) => c.id === catId)?.name ?? "";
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
        <FormField label="Amount" error={errors.amount} className="col-span-full">
          {(props) => (
            <MoneyInput
              {...props}
             
              ref={amountRef}
              autoFocus
              value={current.amount}
              onValueChange={(amount) => change({ amount }, "amount")}
            />
          )}
        </FormField>
        <FormField label="Date" error={errors.date}>
          {(props) => (
            <Input {...props} type="date" required value={current.date} onChange={(e) => change({ date: e.target.value }, "date")} />
          )}
        </FormField>
        <FormField label="Category" error={errors.category}>
          {(props) => (
            <Select value={current.categoryId} onValueChange={(categoryId) => change({ categoryId, categoryTouched: true }, "category")}>
              <SelectTrigger {...props} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cats.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField label="Merchant" error={errors.merchant} className="col-span-full">
          {(props) => (
            <MerchantCombobox
              id={props.id}
              label="Merchant"
              className={inputVariants()}
              value={current.merchant}
              invalid={!!errors.merchant}
              describedBy={props["aria-describedby"]}
              onChange={(merchant) => change({ merchant, merchantId: null, refundedExpenseId: null }, "merchant")}
              onPick={(m) => change({ merchant: m.name, merchantId: m.id, refundedExpenseId: null }, "merchant")}
              onCommit={() => {}}
            />
          )}
        </FormField>
        <FormField label={<>Note <span className="font-normal text-muted-foreground">optional</span></>} error={errors.note} className="col-span-full">
          {(props) => (
            <Input {...props} type="text" maxLength={NOTE_MAX} value={current.note} onChange={(e) => change({ note: e.target.value }, "note")} />
          )}
        </FormField>
      </div>
      <div className="flex items-center gap-3">
        <Switch
          id={id("refund")}
          checked={current.refund}
          onCheckedChange={(refund) => change({ refund, refundedExpenseId: null })}
          aria-describedby={id("refund-hint")}
        />
        <div className="flex flex-col">
          <label htmlFor={id("refund")} className="text-sm font-medium">
            This is a refund
          </label>
          <span id={id("refund-hint")} className="text-[13px] text-muted-foreground">
            Saved as a negative amount in this month
          </span>
        </div>
      </div>
      {current.refund && (
        <RefundLink
          id={id("link")}
          rowLabel="this refund"
          merchantId={current.merchantId}
          merchantName={current.merchant}
          value={current.refundedExpenseId}
          categoryName={name}
          error={errors.link}
          onChange={(original) =>
            change(original ? { refundedExpenseId: original.id, categoryId: original.category_id } : { refundedExpenseId: null })
          }
        />
      )}
      <EntryFooter alert={alert} saved={saved} pending={createExpenses.isPending} onCancel={onClose} onSaveAnother={() => void save(true)} />
    </form>
  );
}
